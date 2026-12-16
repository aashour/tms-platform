import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import yaml from 'js-yaml';
import { generate, readTimeoutMs } from './generate.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const apiDir = path.join(here, '../../tms-services/docs/api');
// Sample values for the empty-by-design fields. Not SERA values.
const sample = (over = {}) => ({
  ...yaml.load(fs.readFileSync(path.join(here, 'env/dev.yaml'), 'utf8')),
  namespace: 'gravitee',
  managementContext: { baseUrl: 'https://apim-mgmt.example.test', environmentId: 'DEFAULT', organizationId: 'DEFAULT', vaultKey: 'tms-apim-gko-token' },
  am: { serverUrl: 'https://am.example.test', securityDomain: 'tms', version: 'V4_X', vaultKey: 'tms-am-introspection' },
  externalSecrets: { apiVersion: 'external-secrets.io/v1', store: 'oci-vault', storeKind: 'ClusterSecretStore' },
  bffClientId: 'tms-web-bff',
  rateLimit: { limit: 100, periodTime: 1, periodTimeUnit: 'SECONDS' },
  ...over,
});
const docs = generate(sample(), apiDir);
const of = (kind) => docs.filter((d) => d.kind === kind);

test('one API per service contract, each with the BFF plan on that API\'s all-operations scope only', () => {
  const apis = of('ApiV4Definition');
  assert.equal(apis.length, fs.readdirSync(apiDir).filter((f) => /^[a-z]+-service\.yaml$/.test(f)).length);
  for (const a of apis) assert.deepEqual(a.spec.plans['tms-web-bff'].security.configuration.requiredScopes, [`${a.metadata.name}:*`]);
});

test('bearer is stripped only when X-User-Token is present; X-User-Token is never touched', () => {
  const steps = of('ApiV4Definition')[0].spec.flows[0].request;
  const strip = steps.filter((s) => s.configuration.removeHeaders?.includes('Authorization'));
  assert.equal(strip.length, 1);
  assert.equal(strip[0].condition, "{#request.headers['X-User-Token'] != null}");
  assert.ok(!JSON.stringify(steps).match(/removeHeaders[^\]]*X-User-Token/));
  assert.equal(of('ApiV4Definition')[0].spec.plans['tms-web-bff'].security.configuration.propagateAuthHeader, true);
  assert.deepEqual(steps.map((s) => s.policy), ['rate-limit', 'transform-headers', 'transform-headers', 'transform-headers']);
});

test('only the edge client gets tms-org:rbac.check; the BFF gets no operation scope', () => {
  const holders = of('ApiV4Definition').flatMap((a) => Object.entries(a.spec.plans))
    .filter(([, p]) => p.security.configuration.requiredScopes.includes('tms-org:rbac.check')).map(([k]) => k);
  assert.deepEqual(holders, ['tms-edge']);
  const bff = of('ApiV4Definition').map((a) => a.spec.plans['tms-web-bff'].security.configuration.requiredScopes).flat();
  assert.ok(bff.every((s) => s.endsWith(':*')));
});

test('every plan has a matching Application and Subscription', () => {
  const apps = new Set(of('Application').map((a) => a.metadata.name));
  const subs = new Set(of('Subscription').map((s) => `${s.spec.application.name}|${s.spec.api.name}|${s.spec.plan}`));
  for (const a of of('ApiV4Definition')) for (const p of Object.keys(a.spec.plans)) {
    assert.ok(apps.has(p));
    assert.ok(subs.has(`${p}|${a.metadata.name}|${p}`));
  }
});

test('no credential value in the output: only secret references', () => {
  const res = of('ApiResource')[0].spec.configuration;
  assert.equal(res.clientSecret, '[[ secret `tms-am-introspection-credentials/clientSecret` ]]');
  assert.deepEqual(of('ManagementContext')[0].spec.auth, { secretRef: { name: 'tms-dev-apim-credentials' } });
  assert.equal(of('Secret').length, 0);
});

test('refuses to emit while an env value is empty', () => {
  assert.throws(() => generate(sample({ bffClientId: '' }), apiDir), /env values not set: bffClientId/);
});

test('read timeouts: tms-file 300 s, tms-collab at least 120 s, other APIs keep the default', () => {
  const t = Object.fromEntries(of('ApiV4Definition').map((a) =>
    [a.metadata.name, a.spec.endpointGroups[0].endpoints[0].sharedConfigurationOverride?.http.readTimeout]));
  assert.equal(t['tms-file'], 300000);
  assert.ok(t['tms-collab'] >= 120000);
  for (const [k, v] of Object.entries(t)) if (!readTimeoutMs[k]) assert.equal(v, undefined);
});
