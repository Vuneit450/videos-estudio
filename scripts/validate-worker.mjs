// Validación local: sintaxis, sin secretos/PII, archivos requeridos.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const raiz = new URL('..', import.meta.url).pathname;
let fallos = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FALLO ') + m); if (!c) fallos++; };
for (const f of ['worker/index.js','worker/util.js','scripts/descargar-cola.mjs','wrangler.jsonc','README.md','LICENSE','.dev.vars.example','.github/workflows/deploy.yml','.github/workflows/descargar.yml','.github/workflows/actualizar.yml'])
  ok(existsSync(join(raiz,f)), 'existe ' + f);
for (const f of ['worker/index.js','worker/util.js','scripts/descargar-cola.mjs']) {
  const r = spawnSync(process.execPath, ['--check', join(raiz,f)]);
  ok(r.status === 0, 'sintaxis ' + f);
}
const prohibido = [/account_id\s*[:=]\s*["'][0-9a-f]{16,}/i, /ghp_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /sk-[A-Za-z0-9]{20,}/, /[\w.+-]+@(gmail|hotmail|outlook|yahoo)\.com/i, /BEGIN (RSA |EC )?PRIVATE KEY/];
function recorrer(d){ for (const e of readdirSync(d)) { const p=join(d,e); if (statSync(p).isDirectory()) recorrer(p); else { const t=readFileSync(p,'utf8'); for (const re of prohibido) if (re.test(t)) ok(false, 'patrón prohibido en ' + p); } } }
recorrer(raiz);
const w = readFileSync(join(raiz,'wrangler.jsonc'),'utf8');
ok(!w.includes('account_id":'), 'wrangler sin account_id');
ok(w.includes('"binding": "MEDIOS"'), 'binding R2 MEDIOS');
console.log(fallos ? `\n${fallos} fallo(s)` : '\nTodo verde');
process.exit(fallos ? 1 : 0);
