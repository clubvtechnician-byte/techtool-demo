// Demo Store: all state is one JSON document in storage; photos live in a BlobDb.
// Every method is async so a PocketBase-backed store can replace this one.
import { buildSeed as defaultSeed } from './seed.js';
import { dutyNow } from '../core/dates.js';
import { can } from '../core/permissions.js';
import { validateTool } from '../core/tools.js';
import { codeOn, upsertPeriod } from '../core/roster-merge.js';
import { occurrencesToCreate } from '../core/tasks.js';
import { validateRequest, refreshApplied } from '../core/requests.js';
import { uuid } from './uuid.js';

const KEY = 'techtool.demo.v1';
const MAX_PHOTOS = 4;
const NOT_ALLOWED = 'Not allowed';

const denied = () => new Error(NOT_ALLOWED);
const publicUser = ({ password, ...rest }) => rest;
const newestFirst = list => [...list].reverse();
const byId = (list, id) => list.find(x => x.id === id);

export function createDemoStore({ storage, blobs, now = () => new Date(), seed = defaultSeed }) {
  const listeners = new Set();
  let queue = Promise.resolve();

  const today = () => dutyNow(now()).dutyDate;
  const save = s => storage.setItem(KEY, JSON.stringify(s));
  function load() {
    try {
      const raw = storage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* corrupt state: rebuild below */ }
    const fresh = seed(today(), now());
    save(fresh);
    return fresh;
  }
  const actorOf = s => {
    const u = s.session && byId(s.users, s.session);
    return u && u.active ? u : null;
  };

  // Writes run one at a time, so read-modify-write cycles never interleave.
  function write(fn, { auth = true, notify = true } = {}) {
    const run = async () => {
      const s = load();
      const actor = actorOf(s);
      if (auth && !actor) throw denied();
      const result = await fn(s, actor);
      save(s);
      return result;
    };
    const p = queue.then(run);
    queue = p.catch(() => {});
    return p.then(result => {
      if (notify) listeners.forEach(fn2 => fn2());
      return result;
    });
  }
  const read = async fn => fn(load());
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

  const store = {
    // ---- Session ----
    session: () => read(s => { const u = actorOf(s); return u ? publicUser(u) : null; }),
    login: (username, password) => write((s) => {
      const u = s.users.find(x => x.username === String(username).trim().toLowerCase());
      if (!u || u.password !== password) throw new Error('Wrong username or password.');
      if (!u.active) throw new Error('This account is locked.');
      s.session = u.id;
      return publicUser(u);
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
    createUser: ({ username, displayName, rosterName, tempPassword }) => write((s, me) => {
      need(me, 'users.create');
      const name = String(username).trim().toLowerCase();
      if (!name) throw new Error('Username is required.');
      if (s.users.some(u => u.username === name)) throw new Error('That username is taken.');
      const user = {
        id: uuid(), username: name, displayName: String(displayName).trim(),
        rosterName: String(rosterName).trim().toUpperCase(), role: 'member', phone: '',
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
    setRole: (id, role) => write((s, me) => {
      const target = byId(s.users, id);
      if (role !== 'manager' && role !== 'member') throw denied();
      need(me, 'users.setRole', target);
      target.role = role;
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
      await write(s => {
        const fresh = occurrencesToCreate(s.tasks, s.occs, today());
        for (const o of fresh) s.occs.push({ id: uuid(), ...o, status: 'open', doneBy: null, doneAt: null });
      }, { auth: false, notify: false });
      return read(s => ({
        items: s.occs
          .filter(o => o.status === 'open' && o.dueDate <= date)
          .map(occ => ({ task: byId(s.tasks, occ.taskId), occ }))
          .filter(x => x.task),
        reports: newestFirst(s.reports.filter(r => r.dutyDate === date)),
      }));
    },
    createTask: input => write((s, me) => {
      const task = {
        ...input, id: uuid(), createdBy: me.id, createdAt: now().toISOString(),
        priority: input.priority ?? 2, startDate: input.startDate ?? today(), repeat: input.repeat ?? 'none',
      };
      s.tasks.push(task);
      return task;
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

    createReport: ({ text, photos = [] }) => write(async (s, me) => {
      if (photos.length > MAX_PHOTOS) throw new Error('Up to 4 photos');
      const body = String(text ?? '').trim();
      if (!body && photos.length === 0) throw new Error('Write something or add a photo.');
      const rep = {
        id: uuid(), kind: 'note', author: me.id, authorName: me.rosterName, text: body,
        photos: await putPhotos(photos), dutyDate: today(), createdAt: now().toISOString(),
      };
      s.reports.push(rep);
      return rep;
    }),
    updateReport: (id, { text }) => write((s, me) => {
      const rep = byId(s.reports, id);
      if (!rep || rep.kind !== 'note') throw denied();
      need(me, 'content.edit', { ownerId: rep.author });
      rep.text = String(text ?? '').trim();
      return rep;
    }),
    deleteReport: id => write(async (s, me) => {
      const rep = byId(s.reports, id);
      if (!rep || rep.kind !== 'note') throw denied();
      need(me, 'content.edit', { ownerId: rep.author });
      s.reports = s.reports.filter(r => r.id !== id);
      await dropPhotos(rep.photos);
    }),
    photoUrl: async key => {
      const blob = await blobs.get(key);
      return blob ? URL.createObjectURL(blob) : null;
    },

    // ---- Machines ----
    listMachines: () => read(s => [...s.machines]
      .sort((a, b) => a.number - b.number)
      .map(machine => {
        let last = null;
        for (const l of s.logs) {
          if (l.machineId === machine.id && (!last || l.at >= last.at)) last = l;
        }
        return { machine, last: last ? { at: last.at, byName: last.byName } : null };
      })),
    logService: (machineId, { note = '', photos = [] } = {}) => write(async (s, me) => {
      const machine = byId(s.machines, machineId);
      if (!machine) throw new Error('Machine not found.');
      if (photos.length > MAX_PHOTOS) throw new Error('Up to 4 photos');
      const keys = await putPhotos(photos);
      const at = now().toISOString();
      const log = { id: uuid(), machineId, by: me.id, byName: me.rosterName, at, note: String(note).trim(), photos: keys };
      s.logs.push(log);
      s.reports.push({
        id: uuid(), kind: 'service', author: me.id, authorName: me.rosterName,
        text: `${me.rosterName} serviced machine #${machine.number}`,
        photos: keys, dutyDate: today(), createdAt: at, logId: log.id, machineId,
      });
      return log;
    }),
    undoService: logId => write(async (s, me) => {
      const log = byId(s.logs, logId);
      if (!log) return;
      need(me, 'content.edit', { ownerId: log.by });
      s.logs = s.logs.filter(l => l.id !== logId);
      s.reports = s.reports.filter(r => r.logId !== logId);
      await dropPhotos(log.photos);
    }),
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
    resetDemo: () => write(async s => {
      await dropPhotos((s.reports || []).flatMap(r => r.photos || []));
      Object.keys(s).forEach(k => delete s[k]);
      Object.assign(s, seed(today(), now()));
    }, { auth: false }),
    info: () => ({ persistent: !!storage.persistent }),
  };
  return store;
}
