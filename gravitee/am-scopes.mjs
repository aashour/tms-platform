// Gravitee AM set-up for TMS (AD-14), in one AM security domain. Idempotent.
// 1. Creates every scope callers.yaml needs (missing keys only).
// 2. Gives each caller's AM client (clientId from callers.yaml) its scopes as Default scopes, so a client-credentials
//    request without a scope parameter gets them. Scopes the client already has are kept.
// "apis: all" = tms-<api>:* for every API (allScope). The BFF client id is a placeholder in callers.yaml: pass --bff-client.
// A person runs this; the bearer comes from the environment variable GRAVITEE_AM_TOKEN, never an argument or a file.
//
// Usage (PowerShell, from tms-platform/gravitee):
//   $env:GRAVITEE_AM_TOKEN = Read-Host 'AM management token'
//   node am-scopes.mjs --url https://am-api-nonprod.sera.gov.sa --domain uat --bff-client tms-web --api-dir ../../tms-services/docs/api --dry-run
//   (then the same without --dry-run)
// Optional: --org DEFAULT --env DEFAULT (the defaults).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { loadApis, allScope } from './generate.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// [{ name, clientId, scopes }] per caller, scopes sorted and unique.
export function callerScopes(apiKeys, callers, bffClient) {
  return callers.map((c) => {
    const clientId = c.clientId === '${bffClientId}' ? bffClient : c.clientId;
    if (!clientId) throw new Error(`callers.yaml: ${c.name} has no client id (pass --bff-client)`);
    if (c.apis === 'all') return { name: c.name, clientId, scopes: apiKeys.map(allScope).sort() };
    const scopes = new Set();
    for (const [api, list] of Object.entries(c.apis)) {
      if (!apiKeys.includes(api)) throw new Error(`callers.yaml: ${c.name} calls unknown API ${api}`);
      list.forEach((s) => scopes.add(s));
    }
    return { name: c.name, clientId, scopes: [...scopes].sort() };
  });
}

// The client's scope settings after the change: required scopes set to Default, any other scope left as it was.
export function mergeScopeSettings(existing, required) {
  const out = (existing ?? []).map((s) => (required.includes(s.scope) ? { ...s, defaultScope: true } : s));
  for (const scope of required) if (!out.some((s) => s.scope === scope)) out.push({ scope, defaultScope: true });
  return out;
}

async function call(base, token, method, p, body) {
  const res = await fetch(base + p, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const items = (r) => (Array.isArray(r) ? r : r?.data ?? []);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => {
    const i = process.argv.indexOf(`--${n}`);
    if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
    if (d !== undefined) return d;
    console.error('usage: am-scopes.mjs --url <AM management API> --domain <hrid|name|id> --bff-client <id> --api-dir <dir> [--org DEFAULT] [--env DEFAULT] [--dry-run]');
    process.exit(2);
  };
  const dry = process.argv.includes('--dry-run');
  try {
    const keys = loadApis(arg('api-dir')).map((a) => a.key);
    const callers = callerScopes(keys, yaml.load(fs.readFileSync(path.join(here, 'callers.yaml'), 'utf8')).callers, arg('bff-client'));
    const token = process.env.GRAVITEE_AM_TOKEN;
    if (!token) throw new Error('GRAVITEE_AM_TOKEN is not set');
    const base = `${arg('url').replace(/\/$/, '')}/management/organizations/${arg('org', 'DEFAULT')}/environments/${arg('env', 'DEFAULT')}`;
    const want = arg('domain');
    const domain = items(await call(base, token, 'GET', '/domains?page=0&size=200')).find((d) => [d.hrid, d.name, d.id].includes(want));
    if (!domain) throw new Error(`AM domain ${want} not found`);
    const d = `/domains/${domain.id}`;

    // 1. Scopes.
    const existing = new Set(items(await call(base, token, 'GET', `${d}/scopes?page=0&size=1000`)).map((s) => s.key));
    for (const key of [...new Set(callers.flatMap((c) => c.scopes))].sort()) {
      if (existing.has(key)) { console.log(`scope   exists   ${key}`); continue; }
      if (!dry) await call(base, token, 'POST', `${d}/scopes`, { key, name: key, description: `TMS ${key} (AD-14, tms-platform/gravitee/callers.yaml)` });
      console.log(`scope   ${dry ? 'missing' : 'created'}  ${key}`);
    }

    // 2. Default scopes per client. The list may omit settings, so each match is read in full.
    const apps = items(await call(base, token, 'GET', `${d}/applications?page=0&size=1000`));
    let missing = 0;
    for (const c of callers) {
      let app = null;
      for (const a of apps.filter((a) => [a.clientId, a.settings?.oauth?.clientId, a.name].includes(c.clientId))) {
        const full = await call(base, token, 'GET', `${d}/applications/${a.id}`);
        if (full?.settings?.oauth?.clientId === c.clientId) { app = full; break; }
      }
      if (!app) { console.log(`client  NOT FOUND ${c.clientId}`); missing++; continue; }
      const before = app.settings.oauth.scopeSettings ?? [];
      const after = mergeScopeSettings(before, c.scopes);
      if (JSON.stringify(before) === JSON.stringify(after)) { console.log(`client  ok       ${c.clientId}: ${c.scopes.join(' ')}`); continue; }
      if (!dry) await call(base, token, 'PATCH', `${d}/applications/${app.id}`, { settings: { oauth: { scopeSettings: after } } });
      console.log(`client  ${dry ? 'would set' : 'updated'} ${c.clientId}: ${c.scopes.join(' ')} (Default)`);
    }
    if (missing) throw new Error(`${missing} client(s) not found in domain ${want}`);
  } catch (e) {
    console.error(`am-scopes: ${e.message}`);
    process.exit(1);
  }
}
