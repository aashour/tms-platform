import test from 'node:test';
import assert from 'node:assert/strict';
import { callerScopes, mergeScopeSettings } from './am-scopes.mjs';

test('"all" is tms-<api>:* per API; listed scopes come once per caller; the BFF placeholder takes --bff-client', () => {
  const callers = [
    { name: 'bff', clientId: '${bffClientId}', apis: 'all' },
    { name: 'tms-wf', clientId: 'tms-wf', apis: { 'tms-org': ['tms-org:rbac.read'], 'tms-sla': ['tms-sla:calendar.read', 'tms-org:rbac.read'] } },
  ];
  assert.deepEqual(callerScopes(['tms-org', 'tms-sla'], callers, 'tms-web'), [
    { name: 'bff', clientId: 'tms-web', scopes: ['tms-org:*', 'tms-sla:*'] },
    { name: 'tms-wf', clientId: 'tms-wf', scopes: ['tms-org:rbac.read', 'tms-sla:calendar.read'] },
  ]);
});

test('a caller of an unknown API, or the BFF without a client id, fails', () => {
  assert.throws(() => callerScopes(['tms-org'], [{ name: 'x', clientId: 'x', apis: { 'tms-nope': ['a'] } }]), /unknown API tms-nope/);
  assert.throws(() => callerScopes([], [{ name: 'bff', clientId: '${bffClientId}', apis: 'all' }], undefined), /--bff-client/);
});

test('required scopes become Default; other scopes and their settings stay', () => {
  const before = [{ scope: 'openid', defaultScope: false }, { scope: 'tms-org:rbac.read', defaultScope: false, scopeApproval: 0 }];
  assert.deepEqual(mergeScopeSettings(before, ['tms-org:rbac.read', 'tms-org:directory.read']), [
    { scope: 'openid', defaultScope: false },
    { scope: 'tms-org:rbac.read', defaultScope: true, scopeApproval: 0 },
    { scope: 'tms-org:directory.read', defaultScope: true },
  ]);
});
