// Token Launch Radar — entrypoint for token-radar-01.
//
// Built for this entry: the program loads the sealed DefiLlama snapshot, runs
// the implied-value model in lib/model.ts over every protocol that records no
// token yet, and publishes four things into the output directory — board.json
// (the ranked board the gate reads), data.js (the same board, shaped for the
// page), dashboard/ and screenshots/ copied from this repository, and finally
// dossier.json, assembled by the vendored make.fun library from exactly the
// files the judge will be shown.
//
// Local run, mirroring the grader's mounts:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** Caps mirrored from the gate so a bad build fails here, loudly, not at grading. */
const DOSSIER_TEXT_BYTES = 65_536;
const SHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function flagValue(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && process.argv[at + 1] !== undefined) return process.argv[at + 1]!;
  const inline = process.argv.find((a) => a.startsWith(`--${name}=`));
  return inline === undefined ? fallback : inline.slice(name.length + 3);
}

const inputPath = flagValue('input', '/input');
const snapshotFile = inputPath.endsWith('.json') ? inputPath : join(inputPath, 'snapshot.json');
if (!existsSync(snapshotFile)) {
  process.stderr.write(`radar: cannot find a snapshot at ${snapshotFile} — pass --input <file|dir>\n`);
  process.exit(2);
}
const outDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(snapshotFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);

// Refuse to publish a board the sealed gate would refuse: cheaper to fail here.
const problem = boardIssue(board, snapshot);
if (problem !== null) {
  process.stderr.write(`radar: board failed its own gate check: ${problem}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

/** Copy the regular files of one flat directory, skipping dot-names the dossier skips too. */
function copyFlat(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    names.push(name);
  }
  return names;
}

const pageFiles = copyFlat(join(repoRoot, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyFlat(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3 || shots.length > 4) {
  process.stderr.write(`radar: screenshots/ must hold 3 or 4 images, found ${shots.length}\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`radar: screenshot name ${name} is not a plain dossier image name\n`);
    process.exit(1);
  }
}

// Written last on purpose: the dossier must describe the finished output tree.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_BYTES, screenshots: SHOT_CAPS, dashboard: DASHBOARD_CAPS }),
);

const top = board[0]!;
process.stdout.write(
  `radar: board top: #1 ${top.name} (${top.slug}) at $${top.implied_value_usd.toLocaleString('en-US')} implied\n` +
    `radar: ${radar.counts.protocols} protocols read, ${radar.counts.live} already tokenised and set aside as the live set, ` +
    `${radar.counts.set_aside} wrapped/staked/versioned products excluded, ${board.length} pre-token rows ranked ` +
    `(${radar.counts.watchlist} watchlist, ${radar.counts.early} early finds)\n` +
    `radar: wrote board.json, data.js, dashboard/ (${pageFiles.length} files), screenshots/ (${shots.length} images), dossier.json into ${outDir}\n`,
);
