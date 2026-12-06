// AETHER DRIFTER: SECTOR ZERO — hand-in program (Node 22, stdlib only).
//
// What it does, and nothing else:
//   1. validates the entry on disk (game/ present, index.html in budget,
//      3-4 screenshots, each a real PNG/JPEG under the 256 KiB cap),
//   2. copies game/ and screenshots/ beside this file into /output
//      (or $MAKEFUN_OUTPUT_DIR outside the grader),
//   3. writes /output/dossier.json with buildDossier from the vendored
//      make.fun library, which the gate rebuilds byte for byte.
//
// Deterministic: no clock, no randomness, no network, no browser. Two runs
// over the same repository write the same bytes.
//
// Usage outside the grader:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SCREENSHOT_MAX_BYTES = 262144;
const SCREENSHOT_MAX_COUNT = 4;
const SCREENSHOT_MIN_COUNT = 3;
const GAME_MAX_FILES = 993;
const GAME_MAX_BYTES = 50331648;
const DOSSIER_LIMIT_BYTES = 1572864;

const failures: string[] = [];
const fail = (message: string): void => { failures.push(message); };

// ---- pre-flight: the entry on disk, before anything is copied ----

const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');
const indexPath = join(gameDir, 'index.html');

if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
  fail('game/ is missing or not a directory');
} else if (!existsSync(indexPath)) {
  fail('game/index.html is missing');
} else if (statSync(indexPath).size > INDEX_HTML_MAX_BYTES) {
  fail(`game/index.html is ${statSync(indexPath).size} bytes (max ${INDEX_HTML_MAX_BYTES})`);
}

function countGameEntries(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      files += 1;
      const full = join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) bytes += statSync(full).size;
      else fail(`game/${full.slice(gameDir.length + 1)} is not a plain file or directory`);
    }
  }
  return { files, bytes };
}

if (existsSync(gameDir)) {
  const tally = countGameEntries(gameDir);
  if (tally.files > GAME_MAX_FILES) fail(`game/ holds ${tally.files} entries (max ${GAME_MAX_FILES})`);
  if (tally.bytes > GAME_MAX_BYTES) fail(`game/ totals ${tally.bytes} bytes (max ${GAME_MAX_BYTES})`);
}

const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
  fail('screenshots/ is missing or not a directory');
} else {
  const shots = readdirSync(shotsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length < SCREENSHOT_MIN_COUNT) fail(`screenshots/ holds ${shots.length} images (need ${SCREENSHOT_MIN_COUNT}-${SCREENSHOT_MAX_COUNT})`);
  if (shots.length > SCREENSHOT_MAX_COUNT) fail(`screenshots/ holds ${shots.length} images (max ${SCREENSHOT_MAX_COUNT})`);
  for (const name of shots) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) fail(`screenshots/${name}: bad file name`);
    const full = join(shotsDir, name);
    const size = statSync(full).size;
    if (size > SCREENSHOT_MAX_BYTES) fail(`screenshots/${name} is ${size} bytes (max ${SCREENSHOT_MAX_BYTES})`);
    const head = readFileSync(full).subarray(0, 8);
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) fail(`screenshots/${name} is neither PNG nor JPEG`);
    // PNG dimensions from the IHDR chunk: the gate wants the long side at
    // most 1280 and the short side at least 480.
    if (isPng) {
      const bytes = readFileSync(full);
      if (bytes.length < 33 || bytes.readUInt32BE(12) !== 0x49484452) {
        fail(`screenshots/${name}: PNG header unreadable`);
      } else {
        const width = bytes.readUInt32BE(16);
        const height = bytes.readUInt32BE(20);
        const longSide = Math.max(width, height);
        const shortSide = Math.min(width, height);
        if (longSide > 1280) fail(`screenshots/${name} is ${width}x${height} (long side max 1280)`);
        if (shortSide < 480) fail(`screenshots/${name} is ${width}x${height} (short side min 480)`);
      }
    }
  }
}

if (failures.length > 0) {
  for (const message of failures) console.error(`main.ts: ${message}`);
  process.exitCode = 1;
  process.exit(1);
}

// ---- copy + dossier ----

mkdirSync(outputDir, { recursive: true });
cpSync(gameDir, join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(shotsDir)) cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: SCREENSHOT_MAX_COUNT, max_bytes: SCREENSHOT_MAX_BYTES },
  game_max_files: GAME_MAX_FILES,
  game_max_bytes: GAME_MAX_BYTES,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
  } else {
    throw err;
  }
  process.exitCode = 1;
}

const dossierPath = join(outputDir, 'dossier.json');
if (existsSync(dossierPath) && statSync(dossierPath).size > DOSSIER_LIMIT_BYTES) {
  console.error(`main.ts: dossier.json is ${statSync(dossierPath).size} bytes (max ${DOSSIER_LIMIT_BYTES})`);
  process.exitCode = 1;
}

console.log(`main.ts: wrote ${outputDir} (game/ + screenshots/ + dossier.json)`);
