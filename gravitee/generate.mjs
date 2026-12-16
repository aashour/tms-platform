#!/usr/bin/env node
// GKO generator (rules/gravitee.md): tms-services/docs/api/<service>.yaml -> GKO 4.11 resources for one environment.
// One ApiV4Definition per service, one OAuth2 plan per calling application (callers.yaml), one Application per
// caller, one Subscription per (caller, API), plus the shared ManagementContext, AM resource and ExternalSecrets.
// The output is a pipeline artifact. It is never committed.
//
// node generate.mjs --env env/dev.yaml --api-dir ../../tms-services/docs/api --out gko-dev.yaml
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(f, 'utf8');

// Endpoint read timeouts in ms (gateway default is 10 s). tms-file streams up to 50 MB; tms-collab serves SignalR
// long polls. Field: endpoint sharedConfigurationOverride.http.readTimeout (APIM 4.11 v4 http-proxy).
export const readTimeoutMs = { 'tms-file': 300000, 'tms-collab': 120000 };

// The Gravitee AM scope for every operation of one API, e.g. tms-org:* ("apis: all" in callers.yaml; identity team, 2026-11-28).
export const allScope = (api) => `${api}:*`;

const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

// ${a.b} -> value. Strings go in as written (templates quote where needed); lists and numbers as JSON (valid YAML).
function fill(text, vars) {
  return text.replace(/\$\{([\w.]+)\}/g, (_, p) => {
    const v = get(vars, p);
    if (v === undefined || v === null || v === '') throw new Error(`template value ${p} is empty`);
    return typeof v === 'string' ? v : JSON.stringify(v);
  });
}

function emptyValues(o, prefix = '') {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? emptyValues(v, `${prefix}${k}.`) : v === '' || v == null ? [`${prefix}${k}`] : []);
}

// APIs: one per <service>-service.yaml; the API name is the context path without the version (edge proposal).
export function loadApis(apiDir) {
  return fs.readdirSync(apiDir).filter((f) => /^[a-z]+-service\.yaml$/.test(f)).sort().map((f) => {
    const spec = yaml.load(read(path.join(apiDir, f)));
    const url = spec?.servers?.[0]?.url;
    if (!url) throw new Error(`${f}: servers[0].url missing`);
    const contextPath = new URL(url).pathname.replace(/\/$/, '');
    const m = contextPath.match(/^\/(tms-[a-z]+)\/v\d+$/);
    if (!m) throw new Error(`${f}: context path ${contextPath} is not /tms-<api>/v<n>`);
    return { key: m[1], contextPath, service: f.replace(/\.yaml$/, ''), title: spec.info?.title, version: String(spec.info?.version) };
  });
}

export function generate(env, apiDir) {
  const empty = emptyValues(env);
  if (empty.length) throw new Error(`env values not set: ${empty.join(', ')}`);

  const ns = env.namespace;
  const meta = (name) => ({ name, namespace: ns });
  const contextRef = { name: env.contextName, namespace: ns };

  const apis = loadApis(apiDir);
  const apiKeys = new Set(apis.map((a) => a.key));

  // Callers: "all" = every API, each with its all-operations scope (tms-<api>:*).
  const callers = yaml.load(fill(read(path.join(here, 'callers.yaml')), env)).callers.map((c) => {
    const scopes = c.apis === 'all' ? Object.fromEntries(apis.map((a) => [a.key, [allScope(a.key)]])) : c.apis;
    for (const k of Object.keys(scopes)) if (!apiKeys.has(k)) throw new Error(`callers.yaml: ${c.name} calls unknown API ${k}`);
    return { ...c, scopes };
  });

  const flows = yaml.load(fill(read(path.join(here, 'templates/flows.yaml')), env));
  const planTemplate = read(path.join(here, 'templates/plan.yaml'));

  const docs = yaml.loadAll(fill(read(path.join(here, 'templates/shared.yaml')), env));

  for (const a of apis) {
    const plans = {};
    for (const c of callers.filter((c) => c.scopes[a.key])) {
      plans[c.name] = yaml.load(fill(planTemplate, { ...env, caller: c.name, scopes: c.scopes[a.key] }));
    }
    docs.push({
      apiVersion: 'gravitee.io/v1alpha1',
      kind: 'ApiV4Definition',
      metadata: meta(a.key),
      spec: {
        contextRef,
        name: a.key,
        description: a.title,
        version: a.version,
        type: 'PROXY',
        listeners: [{ type: 'HTTP', paths: [{ path: a.contextPath }], entrypoints: [{ type: 'http-proxy', qos: 'AUTO' }] }],
        endpointGroups: [{
          name: a.service,
          type: 'http-proxy',
          endpoints: [{
            name: a.service,
            type: 'http-proxy',
            inheritConfiguration: false,
            configuration: { target: `http://${a.service}.${env.upstreamNamespace}.svc.cluster.local:80` },
            ...(readTimeoutMs[a.key] && { sharedConfigurationOverride: { http: { readTimeout: readTimeoutMs[a.key] } } }),
            secondary: false,
          }],
        }],
        flowExecution: { mode: 'DEFAULT', matchRequired: false },
        resources: [{ ref: { name: env.amResourceName, namespace: ns } }],
        flows,
        plans,
      },
    });
  }

  for (const c of callers) {
    docs.push({
      apiVersion: 'gravitee.io/v1alpha1',
      kind: 'Application',
      metadata: meta(c.name),
      spec: { contextRef, name: c.name, description: `TMS caller ${c.name} (Gravitee AM client)`, settings: { app: { type: 'service', clientId: c.clientId } } },
    });
    for (const k of Object.keys(c.scopes).sort()) {
      docs.push({
        apiVersion: 'gravitee.io/v1alpha1',
        kind: 'Subscription',
        metadata: meta(`${c.name}--${k}`),
        spec: { api: { name: k }, application: { name: c.name }, plan: c.name },
      });
    }
  }
  return docs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => {
    const i = process.argv.indexOf(`--${n}`);
    if (i < 0 || !process.argv[i + 1]) { console.error(`usage: generate.mjs --env <file> --api-dir <dir> --out <file>`); process.exit(2); }
    return process.argv[i + 1];
  };
  try {
    const docs = generate(yaml.load(read(arg('env'))), arg('api-dir'));
    fs.writeFileSync(arg('out'), docs.map((d) => yaml.dump(d, { lineWidth: -1, noRefs: true })).join('---\n'));
    const count = docs.reduce((m, d) => ({ ...m, [d.kind]: (m[d.kind] || 0) + 1 }), {});
    console.log(JSON.stringify(count));
  } catch (e) {
    console.error(`generate: ${e.message}`);
    process.exit(1);
  }
}
