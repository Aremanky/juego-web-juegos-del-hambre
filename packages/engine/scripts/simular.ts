import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatSimulationMarkdown, runSimulation, type SimReport } from '../src/matchSim.js';

/**
 * Partidas completas de bots (GDD §16): `npm run simular` (12 partidas por modo) o con `--partidas=N`,
 * `--bots=N`, `--mapa=96` y `--modos=visible,parcial,niebla`. Con `--write` reescribe `docs/PARTIDAS.md`.
 */
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const n = Number(arg('partidas', '12'));
const bots = Number(arg('bots', '16'));
const mapSize = Number(arg('mapa', '96'));
const modes = arg('modos', 'visible,parcial,niebla').split(',') as ('visible' | 'parcial' | 'niebla')[];
const t0 = Date.now();
const reports: SimReport[] = [];
for (const visibility of modes) {
  reports.push(runSimulation({ seeds: Array.from({ length: n }, (_, i) => `sim-${i + 1}`), bots, mapSize, visibility, maxMin: 60 }));
  console.error(`${visibility}: ${n} partidas (${Math.round((Date.now() - t0) / 1000)} s)`);
}
const md = formatSimulationMarkdown(reports);
console.log(md);
if (process.argv.includes('--write')) {
  const out = fileURLToPath(new URL('../../../docs/PARTIDAS.md', import.meta.url));
  writeFileSync(out, md);
  console.error(`Escrito en ${out}`);
}
