// Role & self-configurable permission engine.
// 5 roles in rank order: Admin > Manager > Supervisor > Assistant Supervisor > Staff.
// Admin and Manager hold full operational authority and can live-configure every
// permission grant for Supervisor, Assistant Supervisor, and Staff.

export const ROLES = ['admin', 'manager', 'supervisor', 'asst_supervisor', 'staff'];
export const CONFIGURABLE_ROLES = ['supervisor', 'asst_supervisor', 'staff'];

export const ROLE_LABELS = {
  admin: 'Admin',
  manager: 'Manager',
  supervisor: 'Supervisor',
  asst_supervisor: 'Asst. Supervisor',
  staff: 'Staff',
};

export const ROLE_RANK = {
  admin: 5,
  manager: 4,
  supervisor: 3,
  asst_supervisor: 2,
  staff: 1,
};

export const PERMISSION_DEFS = [
  { key: 'announcement.create', label: 'Post announcements', desc: 'Publish team-wide pinned announcements & read-once popups.' },
  { key: 'maintenance.recheck', label: 'Recheck maintenance', desc: 'Approve or ask to redo (Again) completed machine services.' },
  { key: 'content.moderate', label: 'Moderate tasks & reports', desc: 'Edit/delete others’ tasks, reports, announcements & untick for others.' },
  { key: 'projects.manage', label: 'Manage personal projects', desc: 'Assign projects to team members and view Private projects.' },
  { key: 'requests.manage', label: 'Approve shift & leave requests', desc: 'View all shift-change/day-off requests and Approve or Reject.' },
  { key: 'roster.upload', label: 'Upload Excel roster', desc: 'Import and overwrite shift roster periods from .xlsx files.' },
  { key: 'machines.manage', label: 'Manage machine list', desc: 'Add new machine numbers or remove machines from Maintenance.' },
  { key: 'tools.manage', label: 'Manage Tech tools', desc: 'Add, edit, delete, and reorder internal tool paths and links.' },
  { key: 'users.manage', label: 'Manage lower-role users', desc: 'Create accounts, lock/unlock, reset passwords for lower roles.' },
];

export const DEFAULT_ROLE_PERMISSIONS = {
  supervisor: {
    'announcement.create': true,
    'maintenance.recheck': true,
    'content.moderate': true,
    'projects.manage': true,
    'requests.manage': true,
    'roster.upload': true,
    'machines.manage': false,
    'tools.manage': false,
    'users.manage': false,
  },
  asst_supervisor: {
    'announcement.create': true,
    'maintenance.recheck': true,
    'content.moderate': false,
    'projects.manage': true,
    'requests.manage': false,
    'roster.upload': false,
    'machines.manage': false,
    'tools.manage': false,
    'users.manage': false,
  },
  staff: {
    'announcement.create': true,
    'maintenance.recheck': false,
    'content.moderate': false,
    'projects.manage': false,
    'requests.manage': false,
    'roster.upload': false,
    'machines.manage': false,
    'tools.manage': false,
    'users.manage': false,
  },
};

export function normalizeRole(role) {
  if (role === 'member') return 'staff';
  return ROLE_RANK[role] ? role : null;
}

export function roleLabel(role) {
  const r = normalizeRole(role);
  return r ? ROLE_LABELS[r] : String(role ?? '');
}

export function resolveRolePermissions(custom = null) {
  const out = {};
  for (const r of CONFIGURABLE_ROLES) {
    out[r] = { ...DEFAULT_ROLE_PERMISSIONS[r] };
    const over = custom?.[r];
    if (over && typeof over === 'object') {
      for (const { key } of PERMISSION_DEFS) {
        if (typeof over[key] === 'boolean') out[r][key] = over[key];
      }
    }
  }
  return out;
}

const isTopLead = role => role === 'admin' || role === 'manager';

function hasGrant(actor, key, rolePerms) {
  const role = normalizeRole(actor?.role);
  if (!role) return false;
  if (isTopLead(role)) return true;
  const map = rolePerms ?? actor?.rolePerms ?? DEFAULT_ROLE_PERMISSIONS;
  return map?.[role]?.[key] === true;
}

export function assignableRoles(actor) {
  const role = normalizeRole(actor?.role);
  if (role === 'admin') return ['manager', 'supervisor', 'asst_supervisor', 'staff'];
  if (role === 'manager') return ['supervisor', 'asst_supervisor', 'staff'];
  return [];
}

export function can(actor, action, target, rolePerms = null) {
  const role = normalizeRole(actor?.role);
  if (!actor || !role) return false;
  const actorRank = ROLE_RANK[role];
  const targetRole = target?.role ? normalizeRole(target.role) : null;
  const targetRank = targetRole ? ROLE_RANK[targetRole] : 0;
  const lowerTarget = !!target && target.id !== actor.id && !!targetRole && targetRank < actorRank;

  switch (action) {
    case 'permissions.manage':
      return isTopLead(role);
    case 'announcement.create':
      return hasGrant(actor, 'announcement.create', rolePerms);
    case 'roster.upload':
      return hasGrant(actor, 'roster.upload', rolePerms);
    case 'tools.manage':
      return hasGrant(actor, 'tools.manage', rolePerms);
    case 'machines.manage':
      return hasGrant(actor, 'machines.manage', rolePerms);
    case 'requests.viewAll':
    case 'requests.decide':
      return hasGrant(actor, 'requests.manage', rolePerms);
    case 'users.view':
    case 'users.create':
      return hasGrant(actor, 'users.manage', rolePerms);
    case 'users.lock':
    case 'users.resetPassword':
      return hasGrant(actor, 'users.manage', rolePerms) && lowerTarget;
    case 'users.setRole': {
      if (!isTopLead(role) || !lowerTarget) return false;
      if (target?.nextRole !== undefined) {
        const next = normalizeRole(target.nextRole);
        if (!next) return false;
        return assignableRoles(actor).includes(next);
      }
      return true;
    }
    case 'users.setRecheck':
      return hasGrant(actor, 'users.manage', rolePerms) && lowerTarget && !isTopLead(targetRole);
    case 'content.moderate':
      return hasGrant(actor, 'content.moderate', rolePerms);
    case 'task.untick':
      return !!target && (target.doneBy === actor.id || hasGrant(actor, 'content.moderate', rolePerms));
    case 'content.edit':
      return !!target && (target.ownerId === actor.id || hasGrant(actor, 'content.moderate', rolePerms));
    case 'maintenance.recheck':
      return (hasGrant(actor, 'maintenance.recheck', rolePerms) || actor.canRecheck === true)
        && !!target && target.ownerId !== actor.id;
    case 'projects.manage':
      return hasGrant(actor, 'projects.manage', rolePerms);
    case 'project.create':
      return !!target && (target.ownerId === actor.id || hasGrant(actor, 'projects.manage', rolePerms));
    case 'project.edit':
      return !!target && (target.createdBy === actor.id || hasGrant(actor, 'projects.manage', rolePerms));
    case 'project.owner':
      return !!target && target.ownerId === actor.id;
    default:
      return false;
  }
}
