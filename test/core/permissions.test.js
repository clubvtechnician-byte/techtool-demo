import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can } from '../../js/core/permissions.js';

const admin = { id: 'a', role: 'admin' }, mgr = { id: 'm', role: 'manager' }, mgr2 = { id: 'm2', role: 'manager' }, mem = { id: 'u', role: 'member' };

test('user management rules', () => {
  assert.equal(can(mgr, 'users.resetPassword', mem), true);
  assert.equal(can(mgr, 'users.resetPassword', mgr2), false);
  assert.equal(can(mgr, 'users.lock', admin), false);
  // Manager can assign roles below Manager (Supervisor, Asst. Supervisor, Staff), never Manager/Admin.
  assert.equal(can(mgr, 'users.setRole', { ...mem, nextRole: 'supervisor' }), true);
  assert.equal(can(mgr, 'users.setRole', { ...mem, nextRole: 'manager' }), false);
  assert.equal(can(mgr, 'users.setRole', mgr2), false);
  assert.equal(can(admin, 'users.setRole', mgr), true);
  assert.equal(can(admin, 'users.setRole', admin), false);
  // Admin and Manager can live-configure role permissions for lower roles.
  assert.equal(can(admin, 'permissions.manage'), true);
  assert.equal(can(mgr, 'permissions.manage'), true);
  assert.equal(can({ id: 's', role: 'supervisor' }, 'permissions.manage'), false);
  assert.equal(can(mem, 'permissions.manage'), false);
});

test('custom role permissions override defaults dynamically', () => {
  const sup = { id: 's', role: 'supervisor' };
  const staff = { id: 'st', role: 'staff' };
  assert.equal(can(sup, 'requests.decide'), true);
  assert.equal(can(sup, 'tools.manage'), false);
  assert.equal(can(staff, 'roster.upload'), false);
  const custom = {
    supervisor: { 'requests.manage': false, 'tools.manage': true },
    asst_supervisor: {},
    staff: { 'roster.upload': true, 'announcement.create': false },
  };
  assert.equal(can(sup, 'requests.decide', null, custom), false);
  assert.equal(can(sup, 'tools.manage', null, custom), true);
  assert.equal(can(staff, 'roster.upload', null, custom), true);
  assert.equal(can(staff, 'announcement.create', null, custom), false);
});

test('self-targeting and member restrictions on user management', () => {
  assert.equal(can(mgr, 'users.lock', mgr), false);
  assert.equal(can(mgr, 'users.resetPassword', mgr), false);
  assert.equal(can(mgr, 'users.lock', mem), true);
  assert.equal(can(admin, 'users.lock', mgr), true);
  assert.equal(can(admin, 'users.resetPassword', mem), true);
  assert.equal(can(admin, 'users.lock', admin), false);
  assert.equal(can(mem, 'users.lock', mem), false);
  assert.equal(can(mem, 'users.resetPassword', { id: 'z', role: 'member' }), false);
  assert.equal(can(mgr, 'users.setRole', mgr), false);
  assert.equal(can(mem, 'users.setRole', mem), false);
});

test('manager-or-admin actions', () => {
  for (const action of ['roster.upload', 'tools.manage', 'machines.manage', 'requests.viewAll', 'requests.decide', 'users.view', 'users.create']) {
    assert.equal(can(mem, action), false, `member ${action}`);
    assert.equal(can(mgr, action), true, `manager ${action}`);
    assert.equal(can(admin, action), true, `admin ${action}`);
  }
});

test('task.untick and content.edit', () => {
  assert.equal(can(mem, 'task.untick', { doneBy: 'u' }), true);
  assert.equal(can(mem, 'task.untick', { doneBy: 'x' }), false);
  assert.equal(can(mgr, 'task.untick', { doneBy: 'x' }), true);
  assert.equal(can(mem, 'content.edit', { ownerId: 'u' }), true);
  assert.equal(can(mem, 'content.edit', { ownerId: 'x' }), false);
  assert.equal(can(mgr, 'content.edit', { ownerId: 'x' }), true);
  assert.equal(can(admin, 'content.edit', { ownerId: 'x' }), true);
});

test('deny by default', () => {
  assert.equal(can(mgr, 'nope'), false);
  assert.equal(can(null, 'users.view'), false);
  assert.equal(can(undefined, 'roster.upload'), false);
  assert.equal(can(mgr, 'users.lock'), false);
  assert.equal(can(mem, 'task.untick'), false);
  assert.equal(can(mem, 'content.edit'), false);
  assert.equal(can({ id: 'x', role: 'weird' }, 'users.view'), false);
});
