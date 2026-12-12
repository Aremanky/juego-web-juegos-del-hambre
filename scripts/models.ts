/**
 * Descarga los modelos de la GPU de los jugadores (de la foto al personaje y el retrato pintado) a `MODELS_DIR`, una vez,
 * en la instalación.
 *
 *   npx tsx scripts/models.ts [--dest DIR] [--grupos base,cara,estilo] [--comprobar]
 *
 * - Hugging Face: cada archivo se comprueba con su sha256 (el que da Hugging Face para los grandes, y el fijado en el
 *   catálogo cuando lo hay). Se guarda al lado un `.sha256` para no volver a bajarlo ni a calcularlo.
 * - npm (transformers.js y ONNX Runtime Web): el paquete se comprueba con la integridad del registro y se sacan solo
 *   los archivos que hacen falta.
 * - Al final escribe `manifest.json`, que la web lee para saber qué puede usar.
 *
 * Se puede volver a ejecutar: lo que ya está y cuadra no se baja otra vez.
 */
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';
import { MODEL_CATALOG, groupsToInstall, hfUrl, integrityHex, localPath, npmTarballUrl, type HfAsset, type InstalledModels, type ModelEntry, type NpmAsset } from '../packages/shared/src/gpu/models.ts';

/** Modelos que el juego ya no usa (0.13: piezas con SD-Turbo y frases de los bots): si quedan, se borran. */
const RETIRADOS = ['schmuell/sd-turbo-ort-web', 'Xenova/clip-vit-base-patch16', 'onnx-community/Qwen2.5-0.5B-Instruct'];

interface Args {
  dest: string;
  grupos: string | null;
  comprobar: boolean;
}

export function parseArgs(argv: string[], env: Record<string, string | undefined> = process.env): Args {
  const a: Args = { dest: env.MODELS_DIR || 'var/models', grupos: null, comprobar: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--dest') a.dest = argv[++i] ?? a.dest;
    else if (k === '--grupos') a.grupos = argv[++i] ?? null;
    else if (k === '--comprobar') a.comprobar = true;
    else throw new Error(`Opción desconocida: ${k}`);
  }
  return a;
}

const MB = (n: number) => `${(n / 1048576).toFixed(n > 100 * 1048576 ? 0 : 1)} MB`;

async function sha256File(path: string): Promise<string> {
  const h = createHash('sha256');
  await pipeline(createReadStream(path), h);
  return h.digest('hex');
}

/** Descarga a un `.part` calculando el hash por el camino; muestra el avance cada pocos segundos. */
async function download(url: string, to: string, algo: 'sha256' | 'sha512', label: string): Promise<{ hex: string; bytes: number }> {
  await mkdir(dirname(to), { recursive: true });
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`${label}: HTTP ${res.status} al descargar ${url}`);
  const total = Number(res.headers.get('content-length') ?? 0);
  const h = createHash(algo);
  let got = 0;
  let last = Date.now();
  const part = `${to}.part`;
  const body = Readable.fromWeb(res.body as never);
  body.on('data', (c: Buffer) => {
    h.update(c);
    got += c.length;
    if (Date.now() - last > 4000) {
      last = Date.now();
      console.log(`  ${label}: ${MB(got)}${total ? ` de ${MB(total)}` : ''}`);
    }
  });
  await pipeline(body, createWriteStream(part));
  await rename(part, to);
  return { hex: h.digest('hex'), bytes: got };
}

/** Lo que dice Hugging Face de un archivo sin descargarlo: sha256 y tamaño (los grandes) y la versión del repo. */
async function hfHead(url: string): Promise<{ sha256: string | null; size: number | null; commit: string | null }> {
  const res = await fetch(url, { method: 'HEAD', redirect: 'manual' });
  if (res.status >= 400) throw new Error(`HTTP ${res.status} en ${url}`);
  const linked = res.headers.get('x-linked-etag')?.replace(/"/g, '') ?? null;
  const size = Number(res.headers.get('x-linked-size') ?? res.headers.get('content-length') ?? NaN);
  return { sha256: linked && /^[0-9a-f]{64}$/.test(linked) ? linked : null, size: Number.isFinite(size) ? size : null, commit: res.headers.get('x-repo-commit') };
}

export async function hfAsset(dest: string, a: HfAsset, check: boolean): Promise<{ files: { path: string; bytes: number; sha256?: string }[]; revision?: string }> {
  const files: { path: string; bytes: number; sha256?: string }[] = [];
  let revision: string | undefined;
  for (const f of a.files) {
    const rel = localPath(a, f);
    const to = join(dest, rel);
    const side = `${to}.sha256`;
    const pinned = a.sha256?.[f];
    const have = existsSync(to) ? await stat(to) : null;
    const sideHash = existsSync(side) ? (await readFile(side, 'utf8')).trim() : null;
    if (check) {
      if (!have) throw new Error(`Falta ${rel}`);
      const hex = await sha256File(to);
      if ((pinned && hex !== pinned) || (sideHash && hex !== sideHash)) throw new Error(`${rel} no cuadra con su sha256`);
      files.push({ path: rel, bytes: have.size, sha256: hex });
      console.log(`  ✓ ${rel}`);
      continue;
    }
    const url = hfUrl(a.repo, a.revision, f);
    const head = await hfHead(url);
    revision ??= head.commit ?? undefined;
    const want = pinned ?? head.sha256;
    if (have && sideHash && (!want || sideHash === want) && (head.size === null || head.size === have.size)) {
      files.push({ path: rel, bytes: have.size, sha256: sideHash });
      console.log(`  = ${rel} (ya estaba)`);
      continue;
    }
    console.log(`  ↓ ${rel}${head.size ? ` (${MB(head.size)})` : ''}`);
    const { hex, bytes } = await download(url, to, 'sha256', rel);
    if (want && hex !== want) {
      await rm(to, { force: true });
      throw new Error(`${rel}: el sha256 no cuadra (esperado ${want}, llegó ${hex})`);
    }
    await writeFile(side, hex + '\n');
    files.push({ path: rel, bytes, sha256: hex });
  }
  return { files, revision };
}

export async function npmAsset(dest: string, a: NpmAsset, check: boolean): Promise<{ files: { path: string; bytes: number; sha256?: string }[]; revision: string }> {
  const files: { path: string; bytes: number; sha256?: string }[] = [];
  const targets = a.files.map((f) => ({ f, rel: localPath(a, f) }));
  const missing = targets.filter((t) => !existsSync(join(dest, t.rel)));
  if (check || !missing.length) {
    for (const t of targets) {
      const st = existsSync(join(dest, t.rel)) ? await stat(join(dest, t.rel)) : null;
      if (!st) throw new Error(`Falta ${t.rel}`);
      files.push({ path: t.rel, bytes: st.size });
      console.log(`  ${check ? '✓' : '='} ${t.rel}${check ? '' : ' (ya estaba)'}`);
    }
    return { files, revision: `${a.pkg}@${a.version}` };
  }
  const meta = (await (await fetch(`https://registry.npmjs.org/${a.pkg}/${a.version}`)).json()) as { dist?: { tarball?: string; integrity?: string } };
  const tarball = meta.dist?.tarball ?? npmTarballUrl(a.pkg, a.version);
  const want = meta.dist?.integrity ? integrityHex(meta.dist.integrity) : null;
  if (!want || want.algo !== 'sha512') throw new Error(`${a.pkg}@${a.version}: el registro no da la integridad sha512`);
  const tmp = await mkdtemp(join(tmpdir(), 'ceniza-npm-'));
  try {
    const tgz = join(tmp, 'pkg.tgz');
    console.log(`  ↓ ${a.pkg}@${a.version}`);
    const { hex } = await download(tarball, tgz, 'sha512', `${a.pkg}@${a.version}`);
    if (hex !== want.hex) throw new Error(`${a.pkg}@${a.version}: la integridad del paquete no cuadra`);
    const r = spawnSync('tar', ['-xzf', tgz, '-C', tmp, ...a.files.map((f) => `package/${f}`)], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`${a.pkg}: no se pudo descomprimir (¿falta tar?)`);
    for (const t of targets) {
      const to = join(dest, t.rel);
      await mkdir(dirname(to), { recursive: true });
      await rename(join(tmp, 'package', t.f), to);
      files.push({ path: t.rel, bytes: (await stat(to)).size });
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return { files, revision: `${a.pkg}@${a.version}` };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dest = resolve(args.dest);
  const groups = groupsToInstall(args);
  const chosen = MODEL_CATALOG.filter((m) => groups.includes(m.group));
  const mb = chosen.reduce((n, m) => n + m.approxMB, 0);
  console.log(`Modelos en ${dest} — grupos: ${groups.join(', ')} (unos ${mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`})`);
  await mkdir(dest, { recursive: true });
  const manifestPath = join(dest, 'manifest.json');
  const prev: InstalledModels | null = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : null;
  const out: InstalledModels = { v: 1, at: new Date().toISOString(), models: {} };
  for (const r of RETIRADOS) {
    if (!existsSync(join(dest, r))) continue;
    await rm(join(dest, r), { recursive: true, force: true });
    console.log(`Borrado ${r}: el juego ya no lo usa.`);
  }
  // Lo que ya estaba de otros grupos se queda (si sigue en el catálogo y sus archivos siguen ahí).
  const known = new Set<string>(MODEL_CATALOG.map((m) => m.id));
  for (const [id, m] of Object.entries(prev?.models ?? {}) as [ModelEntry['id'], NonNullable<InstalledModels['models'][ModelEntry['id']]>][]) {
    if (known.has(id) && !groups.includes(m.group) && m.files.every((f) => existsSync(join(dest, f.path)))) out.models[id] = m;
  }
  for (const m of chosen) {
    console.log(`\n${m.title} [${m.group}] — ${m.license}`);
    const files: { path: string; bytes: number; sha256?: string }[] = [];
    let revision: string | undefined;
    for (const a of m.assets) {
      const r = a.kind === 'hf' ? await hfAsset(dest, a, args.comprobar) : await npmAsset(dest, a, args.comprobar);
      files.push(...r.files);
      revision = [revision, r.revision].filter(Boolean).join(' + ') || undefined;
    }
    out.models[m.id] = { group: m.group, files, ...(revision ? { revision } : {}) };
  }
  await writeFile(manifestPath, JSON.stringify(out, null, 2) + '\n');
  console.log(`\nListo: ${Object.keys(out.models).length} modelos. Manifiesto en ${manifestPath}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  main().catch((e) => {
    console.error(`\nNo se pudieron instalar los modelos: ${e instanceof Error ? e.message : String(e)}`);
    console.error('Se puede repetir: lo que ya se bajó bien no se vuelve a bajar. La partida funciona sin ellos.');
    process.exit(1);
  });
}
