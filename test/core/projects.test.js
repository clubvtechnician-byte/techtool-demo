import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can } from '../../js/core/permissions.js';
import { canSeeProject, sortProjects } from '../../js/core/projects.js';

const admin = { id: 'u-an', role: 'admin' };
const manager = { id: 'u-binh', role: 'manager' };
const owner = { id: 'u-cuong', role: 'member' };
const other = { id: 'u-dung', role: 'member' };

test('a private project is seen by its owner and managers only', () => {
  const p = { owner: 'u-cuong', visibility: 'private' };
  assert.equal(canSeeProject(owner, p), true);
  assert.equal(canSeeProject(manager, p), true);
  assert.equal(canSeeProject(admin, p), true);
  assert.equal(canSeeProject(other, p), false);
  assert.equal(canSeeProject(other, { ...p, visibility: 'public' }), true);
});

test('who may create, edit and own projects', () => {
  assert.equal(can(owner, 'project.create', { ownerId: 'u-cuong' }), true);
  assert.equal(can(owner, 'project.create', { ownerId: 'u-dung' }), false);
  assert.equal(can(manager, 'project.create', { ownerId: 'u-dung' }), true);
  assert.equal(can(owner, 'project.edit', { createdBy: 'u-binh' }), false);
  assert.equal(can(owner, 'project.edit', { createdBy: 'u-cuong' }), true);
  assert.equal(can(manager, 'project.edit', { createdBy: 'u-cuong' }), true);
  assert.equal(can(owner, 'project.owner', { ownerId: 'u-cuong' }), true);
  assert.equal(can(manager, 'project.owner', { ownerId: 'u-cuong' }), false);
});

test('active projects come before done ones, newest first', () => {
  const list = [
    { id: 'a', status: 'done', createdAt: '2026-12-03' },
    { id: 'b', status: 'active', createdAt: '2026-12-01' },
    { id: 'c', status: 'active', createdAt: '2026-12-02' },
  ];
  assert.deepEqual(sortProjects(list).map(p => p.id), ['c', 'b', 'a']);
});
