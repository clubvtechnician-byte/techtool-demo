// Personal projects: never on the Board. Public ones show on their owner's page to everyone;
// private ones only to their owner and roles granted `projects.manage` (Admin/Manager + configured roles).
import { can } from './permissions.js';

export function canSeeProject(actor, p) {
  return p.visibility === 'public' || p.owner === actor?.id || can(actor, 'projects.manage');
}

// Active before done, newest first within each.
export function sortProjects(list) {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
  });
}
