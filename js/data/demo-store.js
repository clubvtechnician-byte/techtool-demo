// Demo Store: all state is one JSON document in storage; photos live in a BlobDb.
// Every method is async so a PocketBase-backed store can replace this one.
import { buildSeed as defaultSeed } from './seed.js';
import { addDays, dutyDateOf, dutyNow } from '../core/dates.js';
import {
  can, normalizeRole, resolveRolePermissions, CONFIGURABLE_ROLES, PERMISSION_DEFS, assignableRoles,
} from '../core/permissions.js';
import { validateTool } from '../core/tools.js';
import { codeOn, upsertPeriod } from '../core/roster-merge.js';
import { occurrencesToCreate, taskMainShifts } from '../core/tasks.js';
import { taskRecipients, shiftMembers, availableRecipients } from '../core/notify.js';
import { floorShiftOf, publicNote } from '../core/floor.js';
import { findMentions } from '../core/mentions.js';
import { recheckOptions, againOf } from '../core/recheck.js';
import { canSeeProject, sortProjects } from '../core/projects.js';
import { ticketTitle } from '../core/tickets.js';
import { DEFAULT_PIN, pinnedUntil, isPinned, needsPopup } from '../core/announcements.js';
import { validateRequest, refreshApplied } from '../core/requests.js';
import { uuid } from './uuid.js';

export const KEY = 'techtool.demo.v1';
const MAX_PHOTOS = 4;
const FLOOR_DONE_MS = 7 * 24 * 3600 * 1000;
const KEEP_DAYS = 90;
const NOT_ALLOWED = 'Not allowed';

const denied = () => new Error(NOT_ALLOWED);
const publicUser = ({ password, ...rest }) => ({ ...rest, role: normalizeRole(rest.role) ?? rest.role });
const newestFirst = list => [...list].reverse();
const byId = (list, id) => list.find(x => x.id === id);
// One id -> task map per parsed state, so per-occurrence lookups stay cheap as tasks pile up.
const taskMaps = new WeakMap();
const tasksById = (s) => {
  let m = taskMaps.get(s.tasks);
  if (!m) { m = new Map(s.tasks.map(t => [t.id, t])); taskMaps.set(s.tasks, m); }
  return m;
};

export function createDemoStore({ storage, blobs, now = () => new Date(), seed = defaultSeed }) {
  const listeners = new Set();
  let queue = Promise.resolve();

  const today = () => dutyNow(now()).dutyDate;
  // Reads share one parsed copy of the state until the stored string changes (another tab, or a
  // write here); writes always parse their own copy, so nothing a caller does to a read result is
  // ever saved.
  let cache = { raw: null, state: null };
  // True while the last save did not fit in storage and lives only in memory (lost on reload).
  let full = false;
  const save = (s) => {
    full = storage.setItem(KEY, JSON.stringify(s)) === false && !!storage.persistent;
    cache = { raw: null, state: null };
  };
  // Role permissions are resolved from the saved table and hung on each user as a non-enumerable
  // field, so they reach can() through the actor but are never written back by JSON.stringify.
  const permsOf = s => resolveRolePermissions(s.rolePermissions);
  function attachPerms(s) {
    const perms = permsOf(s);
    for (const u of s.users) {
      Object.defineProperty(u, 'rolePerms', { value: perms, enumerable: false, configurable: true, writable: true });
    }
    return s;
  }
  // The lists every saved state has had since the first version. Newer lists (notifications,
  // announcements, projects) may be missing from older saves and are read with `?? []`.
  const CORE_LISTS = ['users', 'periods', 'uploads', 'tasks', 'occs', 'reports', 'machines', 'logs', 'tools', 'requests'];
  const wellFormed = s => !!s && typeof s === 'object' && CORE_LISTS.every(k => Array.isArray(s[k]));
  function load() {
    try {
      const raw = storage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (wellFormed(s)) return attachPerms(s);
      }
    } catch { /* corrupt state: rebuild below */ }
    const fresh = seed(today(), now());
    save(fresh);
    return attachPerms(fresh);
  }
  function loadForRead() {
    let raw = null;
    try { raw = storage.getItem(KEY); } catch { /* treated as missing */ }
    if (raw !== null && raw === cache.raw) return cache.state;
    const state = load();
    try { raw = storage.getItem(KEY); } catch { raw = null; }
    cache = { raw, state };
    return state;
  }
  const sessionUser = (u, s) => ({ ...publicUser(u), rolePerms: permsOf(s) });
  // A malformed saved state (users not a list) means nobody is logged in, so Reset can still run.
  const actorOf = s => {
    const u = s.session && Array.isArray(s.users) && byId(s.users, s.session);
    return u && u.active ? u : null;
  };
  const listOf = value => (Array.isArray(value) ? value : []);
  // Every photo the state points at. Service logs share their photos with their report.
  const photoKeysOf = s => [...listOf(s.reports), ...listOf(s.logs), ...listOf(s.announcements)].flatMap(x => listOf(x?.photos));

  // Once per duty day the first write drops what is older than KEEP_DAYS and no longer needed, so the
  // saved state stays well inside the browser's storage limit. Returns the photos nothing uses now;
  // they are deleted once the pruned state is saved.
  function prune(s) {
    const cutoff = addDays(today(), -KEEP_DAYS);
    const nowIso = now().toISOString();
    const before = new Set(photoKeysOf(s));
    // An unreadable time counts as recent: it stays, and never stops the rest of the pruning.
    const old = iso => !Number.isNaN(Date.parse(iso)) && dutyDateOf(iso) < cutoff;
    const doneLongAgo = o => o.status === 'done' && old(o.doneAt) && o.dueDate < cutoff;
    const occsOf = new Map();
    for (const o of s.occs) {
      if (!occsOf.has(o.taskId)) occsOf.set(o.taskId, []);
      occsOf.get(o.taskId).push(o);
    }
    // One-off tasks and Floor tickets done before the cutoff go together with their occurrences, so
    // a task without occurrences never comes back as new.
    const finished = new Set(s.tasks
      .filter(t => (t.repeat === 'none' || t.assignType === 'ticket') && (occsOf.get(t.id) ?? []).length > 0
        && occsOf.get(t.id).every(doneLongAgo))
      .map(t => t.id));
    s.tasks = s.tasks.filter(t => !finished.has(t.id));
    // Other old done occurrences go too, except each remaining task's newest: it records how far the
    // task has been done, which decides when the next one is due.
    const live = new Set(s.tasks.map(t => t.id));
    const newest = new Map();
    for (const o of s.occs) {
      const n = newest.get(o.taskId);
      if (!n || o.dueDate > n.dueDate) newest.set(o.taskId, o);
    }
    s.occs = s.occs.filter(o => !finished.has(o.taskId)
      && !(doneLongAgo(o) && !(live.has(o.taskId) && newest.get(o.taskId) === o)));
    s.reports = s.reports.filter(r => !(r.dutyDate < cutoff));
    s.requests = s.requests.filter(r => r.status === 'pending' || !listOf(r.days).every(d => d.date < cutoff));
    s.announcements = listOf(s.announcements).filter(a => isPinned(a, nowIso) || !old(a.createdAt));
    // Each machine keeps its last service: the Maintenance page and rechecks read it.
    const lastLog = new Map();
    for (const l of s.logs) {
      const n = lastLog.get(l.machineId);
      if (!n || l.at > n.at) lastLog.set(l.machineId, l);
    }
    s.logs = s.logs.filter(l => !old(l.at) || lastLog.get(l.machineId) === l);
    s.prunedOn = today();
    const after = new Set(photoKeysOf(s));
    return [...before].filter(k => !after.has(k));
  }

  // Writes run one at a time, so read-modify-write cycles never interleave.
  function write(fn, { auth = true, notify = true } = {}) {
    const run = async () => {
      let s = load();
      let unused = [];
      if (s.prunedOn !== today()) {
        // Pruning must never block a write (Reset and login included). If a damaged save trips it,
        // go on with the state as saved, nothing half pruned, and try again the next duty day.
        try { unused = prune(s); } catch { s = load(); s.prunedOn = today(); }
      }
      const actor = actorOf(s);
      if (auth && !actor) throw denied();
      const result = await fn(s, actor);
      save(s);
      if (unused.length) await dropPhotos(unused).catch(() => {});
      return result;
    };
    const p = queue.then(run);
    queue = p.catch(() => {});
    return p.then(result => {
      if (notify) listeners.forEach(fn2 => fn2());
      return result;
    });
  }
  const read = async fn => fn(loadForRead());
  const need = (actor, action, target) => { if (!can(actor, action, target)) throw denied(); };

  const putPhotos = async photos => {
    const keys = [];
    for (const blob of photos) {
      const key = `photo:${uuid()}`;
      await blobs.put(key, blob);
      keys.push(key);
    }
    return keys;
  };
  const dropPhotos = keys => Promise.all((keys || []).map(k => blobs.del(k)));
  // Photos are saved before the write, never inside it: a write keeps the state it loaded until it
  // saves, so waiting on photos there would overwrite whatever another tab saved meanwhile. When the
  // write fails, its new photos are taken away again. fn gets the photo keys as a third argument.
  async function writeWithPhotos(photos, fn) {
    if (photos.length > MAX_PHOTOS) throw new Error('Up to 4 photos');
    const keys = await putPhotos(photos);
    try {
      return await write((s, me) => fn(s, me, keys));
    } catch (err) {
      await dropPhotos(keys).catch(() => {});
      throw err;
    }
  }
  // For writes that stop using photos: they return the keys, which are deleted once the state is saved.
  const thenDrop = async (writing) => {
    await dropPhotos(await writing).catch(() => {});
  };

  // One notification per recipient, written in the same save as the event that causes it.
  // Older saved state may have no list yet; notifications older than 30 days are dropped.
  const NOTE_MS = 30 * 24 * 3600 * 1000;
  function pushNotes(s, recipients, base) {
    const at = now();
    const cutoff = new Date(at.getTime() - NOTE_MS).toISOString();
    s.notifications = (s.notifications ?? []).filter(n => n.createdAt >= cutoff);
    for (const recipient of new Set(recipients)) {
      s.notifications.push({ id: uuid(), recipient, readAt: null, createdAt: at.toISOString(), ...base });
    }
  }
  const myNotes = (s, me) => (s.notifications ?? []).filter(n => n.recipient === me.id);

  // Today's occurrences of repeating tasks are made when first listed. createdAt is when the Floor
  // was first asked about one (spec 7.8, the "Tech asks" news). Most listings find nothing new, so
  // the check is a read and the state is only saved when there is something to add.
  const addFreshOccurrences = async () => {
    const due = await read(s => occurrencesToCreate(s.tasks, s.occs, today()).length);
    if (!due) return;
    await write((s) => {
      const fresh = occurrencesToCreate(s.tasks, s.occs, today());
      const at = now().toISOString();
      for (const o of fresh) s.occs.push({ id: uuid(), ...o, status: 'open', doneBy: null, doneAt: null, createdAt: at });
    }, { auth: false, notify: false });
  };

  // @ mentions in a report: the people named and everyone in the main shifts named, on the
  // report's duty day. rep.notified remembers who was told, so an edit only tells newcomers.
  function notifyMentions(s, me, rep) {
    rep.mentions = findMentions(rep.text, s.users);
    const everyone = [...rep.mentions.userIds, ...shiftMembers(s.periods, s.users, rep.mentions.shifts, rep.dutyDate)];
    const told = new Set(rep.notified ?? []);
    const fresh = [...new Set(everyone)].filter(id => id !== me.id && !told.has(id));
    pushNotes(s, fresh, {
      kind: 'mention', actor: me.id, actorName: me.rosterName, refType: 'report', refId: rep.id, date: rep.dutyDate,
      text: `${me.rosterName} mentioned you: ${rep.text.length > 60 ? `${rep.text.slice(0, 60)}…` : rep.text}`,
    });
    rep.notified = [...told, ...fresh];
  }

  const store = {
    // ---- Session ----
    session: () => read(s => { const u = actorOf(s); return u ? sessionUser(u, s) : null; }),
    login: (username, password) => write((s) => {
      const u = s.users.find(x => x.username === String(username).trim().toLowerCase());
      if (!u || u.password !== password) throw new Error('Wrong username or password.');
      if (!u.active) throw new Error('This account is locked.');
      s.session = u.id;
      return sessionUser(u, s);
    }, { auth: false }),
    logout: () => write(s => { s.session = null; }, { auth: false }),
    changePassword: (oldPassword, next) => write((s, me) => {
      if (me.password !== oldPassword) throw new Error('Current password is wrong.');
      me.password = next;
      me.mustChangePassword = false;
    }),
    updateProfile: ({ displayName, phone }) => write((s, me) => {
      if (displayName !== undefined) me.displayName = String(displayName).trim() || me.displayName;
      if (phone !== undefined) me.phone = String(phone).trim();
      return publicUser(me);
    }),

    // ---- Users ----
    listUsers: () => read(s => {
      if (!actorOf(s)) throw denied();
      return s.users.map(publicUser);
    }),
    createUser: ({ username, displayName, rosterName, tempPassword, role = 'staff' }) => write((s, me) => {
      need(me, 'users.create');
      const name = String(username).trim().toLowerCase();
      if (!name) throw new Error('Username is required.');
      if (s.users.some(u => u.username === name)) throw new Error('That username is taken.');
      const nextRole = normalizeRole(role) ?? 'staff';
      const allowed = assignableRoles(me);
      const assignedRole = allowed.includes(nextRole) ? nextRole : 'staff';
      const user = {
        id: uuid(), username: name, displayName: String(displayName).trim(),
        rosterName: String(rosterName).trim().toUpperCase(), role: assignedRole, phone: '',
        password: tempPassword, active: true, mustChangePassword: true,
      };
      s.users.push(user);
      return publicUser(user);
    }),
    setActive: (id, active) => write((s, me) => {
      const target = byId(s.users, id);
      need(me, 'users.lock', target);
      target.active = !!active;
    }),
    resetPassword: (id, temp) => write((s, me) => {
      const target = byId(s.users, id);
      need(me, 'users.resetPassword', target);
      target.password = temp;
      target.mustChangePassword = true;
    }),
    setCanRecheck: (id, on) => write((s, me) => {
      const target = byId(s.users, id);
      need(me, 'users.setRecheck', target);
      target.canRecheck = !!on;
      return publicUser(target);
    }),
    setRole: (id, role) => write((s, me) => {
      const target = byId(s.users, id);
      const next = normalizeRole(role);
      if (!next) throw denied();
      need(me, 'users.setRole', { ...target, nextRole: next });
      target.role = next;
    }),
    getRolePermissions: () => read(s => permsOf(s)),
    setRolePermission: (role, key, enabled) => write((s, me) => {
      need(me, 'permissions.manage');
      const r = normalizeRole(role);
      if (!CONFIGURABLE_ROLES.includes(r)) throw denied();
      if (!PERMISSION_DEFS.some(p => p.key === key)) throw denied();
      const next = permsOf(s);
      next[r][key] = !!enabled;
      s.rolePermissions = next;
      attachPerms(s);
      return next;
    }),
    resetRolePermissions: () => write((s, me) => {
      need(me, 'permissions.manage');
      delete s.rolePermissions;
      attachPerms(s);
      return permsOf(s);
    }),

    // ---- Roster ----
    listPeriods: () => read(s => s.periods),
    listUploads: () => read(s => newestFirst(s.uploads)),
    saveRoster: (parsed, fileName) => write((s, me) => {
      need(me, 'roster.upload');
      const { startDate, endDate, dates, people, shiftCodes, warnings } = parsed;
      const period = {
        startDate, endDate, dates, people, shiftCodes, warnings,
        id: uuid(), fileName, uploadedBy: me.rosterName.toUpperCase(), uploadedAt: now().toISOString(),
      };
      s.periods = upsertPeriod(s.periods, period);
      s.uploads.push({ id: period.id, fileName, startDate, endDate, uploadedAt: period.uploadedAt, uploadedBy: period.uploadedBy });
      const rosterNameOf = id => byId(s.users, id)?.rosterName;
      s.requests = refreshApplied(s.requests, (requester, iso) => codeOn(s.periods, rosterNameOf(requester), iso));
      return period;
    }),

    // ---- Board: tasks and reports ----
    listBoard: async date => {
      await addFreshOccurrences();
      return read(s => ({
        items: s.occs
          // A period task's single occurrence shows from its first day, though it is due on its last.
          .filter(o => o.status === 'open' && (o.showFrom ?? o.dueDate) <= date)
          .map(occ => ({ task: tasksById(s).get(occ.taskId), occ }))
          .filter(x => x.task),
        // Maintenance lines carry their machine number and the latest recheck of their lot.
        reports: newestFirst(s.reports.filter(r => r.dutyDate === date)).map(r => (r.kind === 'service'
          ? { ...r, machineNumber: byId(s.machines, r.machineId)?.number ?? null, review: byId(s.logs, r.logId)?.review ?? null }
          : r)),
      }));
    },
    createTask: input => write((s, me) => {
      const task = {
        ...input, id: uuid(), createdBy: me.id, createdAt: now().toISOString(),
        priority: input.priority ?? 1, startDate: input.startDate ?? today(), repeat: input.repeat ?? 'none',
        // Floor sees a task only when it is shared; it can only be asked "available?" when shared.
        shareToFloor: !!input.shareToFloor, askAvailable: !!(input.shareToFloor && input.askAvailable),
      };
      s.tasks.push(task);
      const mains = taskMainShifts(task);
      pushNotes(s, taskRecipients(task, { periods: s.periods, users: s.users, actorId: me.id }), {
        kind: 'task_assigned', actor: me.id, actorName: me.rosterName, refType: 'task', refId: task.id, date: task.startDate,
        text: task.assignType === 'shifts'
          ? `${me.rosterName} gave shift ${mains.join(', ')} a task: ${task.title}`
          : `${me.rosterName} gave you a task: ${task.title}`,
      });
      return task;
    }),

    // ---- Tickets from other departments (no login) ----
    // A ticket is a task for the whole team; everyone on a shift today is told.
    submitTicket: ({ text }) => write((s) => {
      const body = String(text ?? '').trim();
      if (!body) throw new Error('Write what is wrong.');
      const at = now().toISOString();
      const task = {
        id: uuid(), assignType: 'ticket', title: ticketTitle(body), note: body, repeat: 'none',
        startDate: today(), priority: 1, createdBy: null, createdAt: at, submittedAt: at,
      };
      s.tasks.push(task);
      pushNotes(s, shiftMembers(s.periods, s.users, ['A', 'B', 'C'], today()), {
        kind: 'ticket', actor: null, actorName: 'Floor', refType: 'task', refId: task.id, date: today(),
        text: `Floor request: ${task.title}`,
      });
      return { id: task.id };
    }, { auth: false }),
    // For the public page: ticket fields only, newest first; never anything else of the app.
    // Tickets done more than a week ago are left out: the page and its news strip never show them.
    listTickets: () => read((s) => {
      const since = new Date(now().getTime() - FLOOR_DONE_MS).toISOString();
      const occOf = new Map(s.occs.map(o => [o.taskId, o]));
      return s.tasks
        .filter(t => t.assignType === 'ticket')
        .sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : a.submittedAt > b.submittedAt ? -1 : 0))
        .flatMap((t) => {
          const occ = occOf.get(t.id);
          const done = occ?.status === 'done';
          if (done && !(occ.doneAt && occ.doneAt >= since)) return [];
          return [{
            id: t.id, text: t.note, submittedAt: t.submittedAt, status: done ? 'done' : 'open',
            doneByName: done ? (byId(s.users, occ.doneBy)?.displayName ?? null) : null,
            doneAt: done ? occ.doneAt : null,
          }];
        });
    }),
    // For the Floor page: shared tasks only, as the Board shows them today plus those done in the last
    // week (the page lists today's; its news strip needs the rest, e.g. one done on last night's shift).
    // Exactly these fields; never priority, maker, assignee or anything else internal.
    listFloorTasks: async () => {
      await addFreshOccurrences();
      return read((s) => {
        const date = today();
        const since = new Date(now().getTime() - FLOOR_DONE_MS).toISOString();
        const shared = new Map(s.tasks.filter(t => t.shareToFloor).map(t => [t.id, t]));
        return s.occs.flatMap((occ) => {
          const task = shared.get(occ.taskId);
          if (!task) return [];
          const done = occ.status === 'done';
          const visible = done
            ? !!occ.doneAt && occ.doneAt >= since
            : (occ.showFrom ?? occ.dueDate) <= date;
          if (!visible) return [];
          return [{
            id: occ.id, title: task.title, note: publicNote(task.note, s.users), dueDate: occ.dueDate,
            shift: floorShiftOf(task, { periods: s.periods, users: s.users, date }),
            status: done ? 'done' : 'open',
            doneByName: done ? (byId(s.users, occ.doneBy)?.displayName ?? null) : null,
            doneAt: done ? occ.doneAt : null,
            askAvailable: !!task.askAvailable, availableAt: occ.availableAt ?? null, askedAt: occ.createdAt ?? null,
          }];
        });
      });
    },
    // The Floor says a task can be done now (on) or takes that back (off). Telling tech happens once
    // per "available"; taking it back tells nobody. The mark stays until the task is done.
    setFloorAvailable: (occId, on) => write((s) => {
      const occ = byId(s.occs, occId);
      const task = occ && byId(s.tasks, occ.taskId);
      if (!task?.shareToFloor || !task.askAvailable) throw new Error('This request is not open to Floor.');
      if (occ.status === 'done') throw new Error('This task is already done.');
      if (!on) {
        occ.availableAt = null;
        return { availableAt: null };
      }
      if (occ.availableAt) return { availableAt: occ.availableAt };
      occ.availableAt = now().toISOString();
      pushNotes(s, availableRecipients(task, { periods: s.periods, users: s.users, date: today() }), {
        kind: 'available', actor: null, actorName: 'Floor', refType: 'task', refId: task.id, date: today(),
        text: `Floor: available for ${task.title}`,
      });
      return { availableAt: occ.availableAt };
    }, { auth: false }),

    // ---- Personal projects (never on the Board) ----
    createProject: ({ ownerId, title, note = '', visibility }) => write((s, me) => {
      const owner = byId(s.users, ownerId);
      if (!owner) throw denied();
      need(me, 'project.create', { ownerId });
      const t = String(title ?? '').trim();
      if (!t) throw new Error('Give it a name.');
      const given = ownerId !== me.id;
      const p = {
        id: uuid(), owner: ownerId, ownerName: owner.rosterName, createdBy: me.id, createdByName: me.rosterName,
        title: t, note: String(note ?? '').trim(), status: 'active',
        // A project you make for yourself starts private; one a manager gives starts public.
        visibility: visibility === 'public' || visibility === 'private' ? visibility : (given ? 'public' : 'private'),
        createdAt: now().toISOString(),
      };
      s.projects = [...(s.projects ?? []), p];
      if (given) {
        pushNotes(s, [ownerId], {
          kind: 'project', actor: me.id, actorName: me.rosterName, refType: 'project', refId: p.id, date: today(),
          text: `${me.rosterName} gave you a project: ${t}`,
        });
      }
      return p;
    }),
    listProjects: ownerId => read(s => {
      const me = actorOf(s);
      if (!me) throw denied();
      return sortProjects((s.projects ?? []).filter(p => p.owner === ownerId && canSeeProject(me, p)));
    }),
    updateProject: (id, { title, note }) => write((s, me) => {
      const p = (s.projects ?? []).find(x => x.id === id);
      if (!p) throw denied();
      need(me, 'project.edit', { createdBy: p.createdBy });
      const t = String(title ?? '').trim();
      if (!t) throw new Error('Give it a name.');
      p.title = t;
      p.note = String(note ?? '').trim();
      return p;
    }),
    setProjectStatus: (id, status) => write((s, me) => {
      const p = (s.projects ?? []).find(x => x.id === id);
      if (!p || (status !== 'active' && status !== 'done')) throw denied();
      need(me, 'project.owner', { ownerId: p.owner });
      p.status = status;
      return p;
    }),
    setProjectVisibility: (id, visibility) => write((s, me) => {
      const p = (s.projects ?? []).find(x => x.id === id);
      if (!p || (visibility !== 'public' && visibility !== 'private')) throw denied();
      need(me, 'project.owner', { ownerId: p.owner });
      p.visibility = visibility;
      return p;
    }),
    deleteProject: id => write((s, me) => {
      const p = (s.projects ?? []).find(x => x.id === id);
      if (!p) throw denied();
      need(me, 'project.edit', { createdBy: p.createdBy });
      s.projects = s.projects.filter(x => x.id !== id);
    }),

    // ---- Announcements ----
    createAnnouncement: ({ title, text = '', photos = [], pinDays = DEFAULT_PIN }) => writeWithPhotos(photos, (s, me, keys) => {
      need(me, 'announcement.create');
      const t = String(title ?? '').trim();
      if (!t) throw new Error('Give it a title.');
      const at = now().toISOString();
      const a = {
        id: uuid(), author: me.id, authorName: me.rosterName, title: t, text: String(text ?? '').trim(),
        photos: keys, createdAt: at, pinnedUntil: pinnedUntil(at, Number(pinDays) || 0),
        readBy: [],
      };
      s.announcements = [...(s.announcements ?? []), a];
      const everyoneElse = s.users.filter(u => u.active !== false && u.id !== me.id).map(u => u.id);
      pushNotes(s, everyoneElse, {
        kind: 'announcement', actor: me.id, actorName: me.rosterName, refType: 'announcement', refId: a.id,
        date: today(), text: `${me.rosterName}: ${t}`,
      });
      return a;
    }),
    listPinnedAnnouncements: () => read(s => {
      const at = now().toISOString();
      return newestFirst((s.announcements ?? []).filter(a => isPinned(a, at)));
    }),
    getAnnouncement: id => read(s => (s.announcements ?? []).find(a => a.id === id) ?? null),
    // The announcements still to pop up for me, oldest first (spec 7.9). Nobody sees who read what.
    listAnnouncementsToRead: () => read((s) => {
      const me = actorOf(s);
      if (!me) return [];
      const at = now().toISOString();
      return (s.announcements ?? []).filter(a => needsPopup(a, me.id, at));
    }),
    // "I've read it": never pops up again for me, and its bell notification is read too.
    markAnnouncementRead: id => write((s, me) => {
      const a = (s.announcements ?? []).find(x => x.id === id);
      if (a && !(a.readBy ?? []).includes(me.id)) a.readBy = [...(a.readBy ?? []), me.id];
      const at = now().toISOString();
      myNotes(s, me).forEach((n) => {
        if (n.refType === 'announcement' && n.refId === id && !n.readAt) n.readAt = at;
      });
    }),
    unpinAnnouncement: id => write((s, me) => {
      const a = (s.announcements ?? []).find(x => x.id === id);
      if (!a) throw denied();
      need(me, 'content.edit', { ownerId: a.author });
      a.pinnedUntil = null;
      return a;
    }),
    updateAnnouncement: (id, { title, text }) => write((s, me) => {
      const a = (s.announcements ?? []).find(x => x.id === id);
      if (!a) throw denied();
      need(me, 'content.edit', { ownerId: a.author });
      const t = String(title ?? '').trim();
      if (!t) throw new Error('Give it a title.');
      a.title = t;
      a.text = String(text ?? '').trim();
      return a;
    }),
    deleteAnnouncement: id => thenDrop(write((s, me) => {
      const a = (s.announcements ?? []).find(x => x.id === id);
      if (!a) throw denied();
      need(me, 'content.edit', { ownerId: a.author });
      s.announcements = s.announcements.filter(x => x.id !== id);
      return a.photos;
    })),

    // ---- Notifications ----
    listNotifications: () => read(s => {
      const me = actorOf(s);
      if (!me) throw denied();
      return newestFirst(myNotes(s, me));
    }),
    unreadCount: () => read(s => {
      const me = actorOf(s);
      return me ? myNotes(s, me).filter(n => !n.readAt).length : 0;
    }),
    markNotificationRead: id => write((s, me) => {
      const n = myNotes(s, me).find(x => x.id === id);
      if (n && !n.readAt) n.readAt = now().toISOString();
    }),
    markAllNotificationsRead: () => write((s, me) => {
      const at = now().toISOString();
      myNotes(s, me).forEach(n => { if (!n.readAt) n.readAt = at; });
    }),
    tick: occId => write((s, me) => {
      const occ = byId(s.occs, occId);
      if (!occ) throw new Error('Task not found.');
      if (occ.status === 'done') return occ;
      const task = byId(s.tasks, occ.taskId);
      occ.status = 'done';
      occ.doneBy = me.id;
      occ.doneAt = now().toISOString();
      s.reports.push({
        id: uuid(), kind: 'task_done', author: me.id, authorName: me.rosterName, text: task.title,
        photos: [], dutyDate: today(), createdAt: occ.doneAt, occId: occ.id, taskId: task.id,
      });
      return occ;
    }),
    untick: occId => write((s, me) => {
      const occ = byId(s.occs, occId);
      if (!occ) throw new Error('Task not found.');
      // Undo pressed twice, or in two places: the first one already reopened it.
      if (occ.status !== 'done') return occ;
      // Reopening it would put a task nobody can see or delete back among the open ones.
      if (!byId(s.tasks, occ.taskId)) throw new Error('This task was deleted.');
      need(me, 'task.untick', { doneBy: occ.doneBy });
      occ.status = 'open';
      occ.doneBy = null;
      occ.doneAt = null;
      s.reports = s.reports.filter(r => !(r.kind === 'task_done' && r.occId === occId));
      return occ;
    }),
    deleteTask: id => write((s, me) => {
      const task = byId(s.tasks, id);
      if (!task) return;
      need(me, 'content.edit', { ownerId: task.createdBy });
      s.tasks = s.tasks.filter(t => t.id !== id);
      s.occs = s.occs.filter(o => !(o.taskId === id && o.status === 'open'));
    }),

    createReport: ({ text, photos = [] }) => writeWithPhotos(photos, (s, me, keys) => {
      const body = String(text ?? '').trim();
      if (!body && photos.length === 0) throw new Error('Write something or add a photo.');
      const rep = {
        id: uuid(), kind: 'note', author: me.id, authorName: me.rosterName, text: body,
        photos: keys, dutyDate: today(), createdAt: now().toISOString(),
      };
      s.reports.push(rep);
      notifyMentions(s, me, rep);
      return rep;
    }),
    updateReport: (id, { text }) => write((s, me) => {
      const rep = byId(s.reports, id);
      if (!rep || rep.kind !== 'note') throw denied();
      need(me, 'content.edit', { ownerId: rep.author });
      rep.text = String(text ?? '').trim();
      notifyMentions(s, me, rep);
      return rep;
    }),
    deleteReport: id => thenDrop(write((s, me) => {
      const rep = byId(s.reports, id);
      if (!rep || rep.kind !== 'note') throw denied();
      need(me, 'content.edit', { ownerId: rep.author });
      s.reports = s.reports.filter(r => r.id !== id);
      return rep.photos;
    })),
    photoUrl: async key => {
      const blob = await blobs.get(key);
      return blob ? URL.createObjectURL(blob) : null;
    },

    // ---- Machines ----
    listMachines: () => read((s) => {
      const logsOf = new Map();
      for (const l of s.logs) {
        if (!logsOf.has(l.machineId)) logsOf.set(l.machineId, []);
        logsOf.get(l.machineId).push(l);
      }
      return [...s.machines]
        .sort((a, b) => a.number - b.number)
        .map((machine) => {
          const logs = logsOf.get(machine.id) ?? [];
          let last = null;
          for (const l of logs) if (!last || l.at >= last.at) last = l;
          return { machine, last: last ? { at: last.at, byName: last.byName, review: last.review ?? null } : null, again: againOf(logs) };
        });
    }),
    // Rechecking a Done: Approve, or Again with a comment (the doer is told). Any rechecker may
    // overwrite an earlier result while the lot is still within its window.
    reviewService: (logId, { result, comment = '' }) => write((s, me) => {
      const log = byId(s.logs, logId);
      if (!log || (result !== 'approve' && result !== 'again')) throw denied();
      const latest = s.logs.filter(l => l.machineId === log.machineId).reduce((a, b) => (b.at > a.at ? b : a));
      const options = recheckOptions(me, log, { nowIso: now().toISOString(), isLatest: latest.id === log.id });
      if (!(result === 'approve' ? options.approve : options.again)) throw denied();
      const text = String(comment ?? '').trim();
      if (result === 'again' && !text) throw new Error('Say what needs redoing.');
      log.review = { result, by: me.id, byName: me.rosterName, at: now().toISOString(), comment: text };
      if (result === 'again') {
        const number = byId(s.machines, log.machineId)?.number ?? '?';
        pushNotes(s, [log.by].filter(id => id !== me.id), {
          kind: 'maintenance_again', actor: me.id, actorName: me.rosterName, refType: 'log', refId: log.id, date: today(),
          text: `${me.rosterName} asked you to redo machine #${number}: ${text}`,
        });
      }
      return log;
    }),
    // Lots I may still recheck that nobody has checked yet, newest first.
    listToRecheck: () => read(s => {
      const me = actorOf(s);
      if (!me) throw denied();
      const at = now().toISOString();
      return newestFirst(s.logs
        .filter(l => !l.review && recheckOptions(me, l, { nowIso: at, isLatest: true }).approve)
        .map(log => ({ machine: byId(s.machines, log.machineId), log }))
        .filter(x => x.machine));
    }),
    logService: (machineId, { note = '', photos = [] } = {}) => writeWithPhotos(photos, (s, me, keys) => {
      const machine = byId(s.machines, machineId);
      if (!machine) throw new Error('Machine not found.');
      const at = now().toISOString();
      const log = { id: uuid(), machineId, by: me.id, byName: me.rosterName, at, note: String(note).trim(), photos: keys };
      s.logs.push(log);
      s.reports.push({
        id: uuid(), kind: 'service', author: me.id, authorName: me.rosterName,
        text: `${me.rosterName} serviced machine #${machine.number}`,
        photos: keys, dutyDate: today(), createdAt: at, logId: log.id, machineId,
      });
      // Everyone who may recheck this Done is asked to check the machine.
      const checkers = s.users.filter(u => u.active !== false && can(u, 'maintenance.recheck', { ownerId: me.id })).map(u => u.id);
      pushNotes(s, checkers, {
        kind: 'maintenance_done', actor: me.id, actorName: me.rosterName, refType: 'log', refId: log.id, date: today(),
        text: `${me.rosterName} done machine #${machine.number}. Please check it.`,
      });
      return log;
    }),
    undoService: logId => thenDrop(write((s, me) => {
      const log = byId(s.logs, logId);
      if (!log) return [];
      need(me, 'content.edit', { ownerId: log.by });
      // Once rechecked, only roles with content.moderate may take a Done back, so a result is never lost quietly.
      if (log.review && !can(me, 'content.moderate')) throw denied();
      s.logs = s.logs.filter(l => l.id !== logId);
      s.reports = s.reports.filter(r => r.logId !== logId);
      return log.photos;
    })),
    machineHistory: id => read(s => newestFirst(s.logs.filter(l => l.machineId === id))),
    addMachine: number => write((s, me) => {
      need(me, 'machines.manage');
      const n = Number(number);
      if (!Number.isInteger(n) || n <= 0) throw new Error('Enter a machine number.');
      if (s.machines.some(m => m.number === n)) throw new Error(`Machine #${n} already exists.`);
      const machine = { id: uuid(), number: n };
      s.machines.push(machine);
      return machine;
    }),
    removeMachine: id => write((s, me) => {
      need(me, 'machines.manage');
      s.machines = s.machines.filter(m => m.id !== id);
    }),

    // ---- Tools ----
    listTools: () => read(s => [...s.tools].sort((a, b) => a.order - b.order)),
    saveTool: tool => write((s, me) => {
      need(me, 'tools.manage');
      const existing = tool.id && byId(s.tools, tool.id);
      const check = validateTool({ ...existing, ...tool });
      if (!check.ok) throw new Error(check.error);
      if (existing) return Object.assign(existing, tool);
      const order = s.tools.reduce((max, t) => Math.max(max, t.order), -1) + 1;
      const created = { instructions: '', ...tool, id: uuid(), order };
      s.tools.push(created);
      return created;
    }),
    deleteTool: id => write((s, me) => {
      need(me, 'tools.manage');
      s.tools = s.tools.filter(t => t.id !== id);
    }),
    reorderTools: ids => write((s, me) => {
      need(me, 'tools.manage');
      ids.forEach((id, i) => { const t = byId(s.tools, id); if (t) t.order = i; });
    }),

    // ---- Requests ----
    listRequests: ({ status } = {}) => read(s => {
      const me = actorOf(s);
      if (!me) throw denied();
      const all = can(me, 'requests.viewAll');
      return newestFirst(s.requests.filter(r => (all || r.requester === me.id) && (!status || r.status === status)));
    }),
    createRequest: ({ kind, days, toCode, reason }) => write((s, me) => {
      const fromCodeOn = iso => codeOn(s.periods, me.rosterName, iso);
      const pendingDays = new Set(s.requests
        .filter(r => r.requester === me.id && r.status === 'pending')
        .flatMap(r => r.days.map(d => d.date)));
      const checked = validateRequest({ kind, days, toCode }, { today: today(), fromCodeOn, pendingDays });
      if (!checked.ok) throw new Error(checked.error);
      const request = {
        id: uuid(), requester: me.id, kind,
        days: [...new Set(days)].sort().map(date => ({ date, fromCode: fromCodeOn(date) })),
        toCode, reason: String(reason ?? '').trim(), status: 'pending', createdAt: now().toISOString(),
      };
      s.requests.push(request);
      return request;
    }),
    cancelRequest: id => write((s, me) => {
      const r = byId(s.requests, id);
      if (!r || r.requester !== me.id || r.status !== 'pending') throw denied();
      r.status = 'cancelled';
      return r;
    }),
    decideRequest: (id, decision) => write((s, me) => {
      need(me, 'requests.decide');
      const r = byId(s.requests, id);
      if (!r || r.status !== 'pending' || (decision !== 'approved' && decision !== 'rejected')) throw denied();
      r.status = decision;
      r.decidedBy = me.id;
      r.decidedAt = now().toISOString();
      return r;
    }),

    // ---- Misc ----
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    resetDemo: () => thenDrop(write((s) => {
      const photos = [...new Set(photoKeysOf(s))];
      Object.keys(s).forEach(k => delete s[k]);
      Object.assign(s, seed(today(), now()));
      return photos;
    }, { auth: false })),
    info: () => ({ persistent: !!storage.persistent, full }),
  };
  return store;
}
