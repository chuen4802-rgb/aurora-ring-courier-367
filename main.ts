// Aurora Ring Courier — make.fun entry point (Node 22+, standard library only).
// The deliverable is the static game/ folder beside this file (index.html plus ES
// modules, no library and no network request) together with screenshots/.
// Running this file copies both into MAKEFUN_OUTPUT_DIR (default /output) and
// writes dossier.json there with the vendored make.fun library, which is the
// summary the judge reads. Locally:  node serve.ts  then open the printed URL.
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Scorer caps: dossier text budget, at most four screenshots of 256 KiB each,
// and generous ceilings on the game tree itself. Only text_max_bytes shapes
// the dossier bytes; the rest refuse entries the scorer would refuse anyway.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryIntoOutput(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(here, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shots = join(here, 'screenshots');
  if (existsSync(shots)) cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
}

copyEntryIntoOutput();
try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, caps));
  console.log(`dossier.json written to ${outputDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // The grader keeps a run's output, so surface the refusal here, locally,
  // where it can still be fixed before submitting.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
