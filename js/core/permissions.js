// Role permissions: roles are 'admin' | 'manager' | 'member'. Deny by default.
const isStaffLead = actor => actor.role === 'manager' || actor.role === 'admin';

export function can(actor, action, target) {
  if (!actor || !actor.role) return false;
  switch (action) {
    case 'roster.upload':
    case 'tools.manage':
    case 'machines.manage':
    case 'requests.viewAll':
    case 'requests.decide':
    case 'users.view':
    case 'users.create':
      return isStaffLead(actor);
    case 'users.lock':
    case 'users.resetPassword':
      if (!target || target.id === actor.id) return false;
      if (actor.role === 'admin') return true;
      return actor.role === 'manager' && target.role === 'member';
    case 'users.setRole':
      return actor.role === 'admin' && !!target && target.role !== 'admin';
    case 'task.untick':
      return !!target && (target.doneBy === actor.id || isStaffLead(actor));
    case 'content.edit':
      return !!target && (target.ownerId === actor.id || isStaffLead(actor));
    // Rechecking a Done: managers, the admin, and members given the flag; never your own lot.
    case 'maintenance.recheck':
      return (isStaffLead(actor) || actor.canRecheck === true) && !!target && target.ownerId !== actor.id;
    case 'users.setRecheck':
      return isStaffLead(actor) && !!target && target.role === 'member';
    // Personal projects: make your own, or a manager gives one; whoever made it (or a manager)
    // edits and deletes it; its owner marks it done and chooses who can see it.
    case 'project.create':
      return !!target && (target.ownerId === actor.id || isStaffLead(actor));
    case 'project.edit':
      return !!target && (target.createdBy === actor.id || isStaffLead(actor));
    case 'project.owner':
      return !!target && target.ownerId === actor.id;
    default:
      return false;
  }
}
