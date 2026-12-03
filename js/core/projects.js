// Personal projects: never on the Board. Public ones show on their owner's page to everyone;
// private ones only to their owner, managers and the admin.
const isStaffLead = actor => actor?.role === 'manager' || actor?.role === 'admin';

export function canSeeProject(actor, p) {
  return p.visibility === 'public' || p.owner === actor?.id || isStaffLead(actor);
}

// Active before done, newest first within each.
export function sortProjects(list) {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}
