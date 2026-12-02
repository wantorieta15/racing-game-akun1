// main.ts — Senja Drift entry program (Node 22, standard library only).
//
// Stages the entry for the grader: mirrors game/ and screenshots/ from
// beside this file into /output (or $MAKEFUN_OUTPUT_DIR) and asks the
// kit's buildDossier to write /output/dossier.json there.
//
// Local check: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// ---------------------------------------------------------------------------
// Entry settings
// ---------------------------------------------------------------------------

interface EntryPaths {
  sourceRoot: string;
  outputRoot: string;
}

// The scorer's own caps, as the kit documents them: text_max_bytes is the
// only one that shapes the dossier bytes; the rest refuse an entry the
// scorer would refuse anyway (more than 4 screenshots, or one over 256 KiB;
// more than 993 files in game/, more than 48 MiB of game files in all, or
// a path under game/ over 1000 bytes).
const ENTRY_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SCREENSHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function resolvePaths(): EntryPaths {
  const sourceRoot = fileURLToPath(new URL('.', import.meta.url));
  const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  return { sourceRoot, outputRoot };
}

function stageAssets(paths: EntryPaths): void {
  const { sourceRoot, outputRoot } = paths;
  fs.mkdirSync(outputRoot, { recursive: true });
  fs.cpSync(path.join(sourceRoot, 'game'), path.join(outputRoot, 'game'), { recursive: true });
  const shotsOut = path.join(outputRoot, 'screenshots');
  fs.mkdirSync(shotsOut, { recursive: true });
  const shotsIn = path.join(sourceRoot, 'screenshots');
  if (fs.existsSync(shotsIn)) fs.cpSync(shotsIn, shotsOut, { recursive: true });
}

// ---------------------------------------------------------------------------
// Refusal diagnostics: every check buildDossier applies, reported at once
// ---------------------------------------------------------------------------

function pretty(n: number): string {
  return n.toLocaleString('en-US');
}

function isDirectory(p: string): boolean {
  try {
    return fs.lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readEntries(dirPath: string, shown: string, found: string[]): fs.Dirent[] {
  try {
    return fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    found.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

interface WalkedTree {
  files: { rel: string; bytes: number }[];
  dirs: string[];
  entries: number;
  topCounts: Map<string, number>;
}

// Walks the tree under `treeRoot` the way buildDossier walks it: every
// file, directory and link is an entry, and the files' sizes are summed.
function walkTree(treeRoot: string, rootLabel: string, found: string[]): WalkedTree {
  const files: { rel: string; bytes: number }[] = [];
  const dirs: string[] = [];
  const topCounts = new Map<string, number>();
  let entries = 0;

  const visit = (rel: string): void => {
    const dirPath = rel === '' ? treeRoot : path.join(treeRoot, rel);
    const shown = rel === '' ? `${rootLabel}/` : `${rootLabel}/${rel}/`;
    for (const entry of readEntries(dirPath, shown, found)) {
      const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
      entries += 1;
      if (rel !== '') {
        const top = relPath.split('/')[0]!;
        topCounts.set(top, (topCounts.get(top) ?? 0) + 1);
      }
      const st = fs.lstatSync(path.join(treeRoot, relPath));
      if (st.isDirectory()) {
        dirs.push(relPath);
        visit(relPath);
      } else if (st.isFile()) {
        files.push({ rel: relPath, bytes: st.size });
      } else {
        found.push(`dossier: ${rootLabel}/${relPath} is a symbolic link or special file (${rootLabel}/ holds plain files and directories only)`);
      }
    }
  };

  visit('');
  return { files, dirs, entries, topCounts };
}

function overlongPaths(treeRoot: string, maxPathBytes: number): string[] {
  const longPaths: string[] = [];
  const visit = (rel: string): void => {
    const dirPath = rel === '' ? treeRoot : path.join(treeRoot, rel);
    const unreadable: string[] = [];
    for (const entry of readEntries(dirPath, rel === '' ? 'game/' : `game/${rel}/`, unreadable)) {
      const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(relPath) > maxPathBytes) {
        longPaths.push(`dossier cap: game/${relPath} is a path of ${pretty(Buffer.byteLength(relPath))} bytes (max ${pretty(maxPathBytes)})`);
      }
      if (entry.isDirectory()) visit(relPath);
    }
  };
  visit('');
  return longPaths;
}

function checkGameTree(dir: string, caps: DossierCaps, found: string[]): void {
  const treeRoot = path.join(dir, 'game');
  const flat = caps as unknown as Record<string, number | undefined>;
  const maxEntries = flat.game_max_files ?? Infinity;
  const maxTreeBytes = flat.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeRoot)) {
    found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return;
  }

  const longPaths = overlongPaths(treeRoot, maxPathBytes);
  found.push(...longPaths.slice(0, 5));
  if (longPaths.length > 5) {
    found.push(`dossier cap: ... and ${pretty(longPaths.length - 5)} more paths under game/ over ${pretty(maxPathBytes)} bytes`);
  }

  const { files, dirs, entries, topCounts } = walkTree(treeRoot, 'game', found);
  if (entries > maxEntries) {
    const most = [...topCounts].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${pretty(count)})`);
    found.push(`dossier cap: game/ has ${pretty(entries)} files and directories (max ${pretty(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
  }
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  if (total > maxTreeBytes) {
    const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3)
      .map((f) => `game/${f.rel} (${pretty(f.bytes)} bytes)`);
    found.push(`dossier cap: game/'s files come to ${pretty(total)} bytes (max ${pretty(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
  }
  const index = files.find((f) => f.rel === 'index.html');
  if (dirs.includes('index.html')) {
    found.push('dossier: game/index.html is a directory, not the page');
  } else if (index === undefined) {
    found.push(`dossier: game/index.html is missing (the page a browser opens, at game/'s root)`);
  } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: game/index.html is ${pretty(index.bytes)} bytes (max ${pretty(INDEX_HTML_MAX_BYTES)})`);
  }
}

function checkScreenshots(dir: string, caps: DossierCaps, found: string[]): void {
  const shotsDir = path.join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  // Plain files whose names do not start with '.', in name order, as
  // buildDossier reads them.
  const shots = readEntries(shotsDir, 'screenshots/', found)
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (shots.length > maxShots) {
    found.push(`dossier cap: screenshots/ has ${pretty(shots.length)} files (max ${pretty(maxShots)}): ${shots.join(', ')}`);
  }
  for (const name of shots) {
    const shotPath = path.join(shotsDir, name);
    if (!SCREENSHOT_NAME.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = fs.lstatSync(shotPath).size;
    if (bytes > maxShotBytes) {
      found.push(`dossier cap: screenshots/${name} is ${pretty(bytes)} bytes (max ${pretty(maxShotBytes)})`);
    }
    const head = Buffer.alloc(8);
    const fd = fs.openSync(shotPath, 'r');
    try {
      fs.readSync(fd, head, 0, 8, 0);
    } finally {
      fs.closeSync(fd);
    }
    const isPng = head.equals(PNG_MAGIC);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
    }
  }
}

function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  checkGameTree(dir, caps, found);
  checkScreenshots(dir, caps, found);
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal collectRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = collectRefusals(dir, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function writeDossier(paths: EntryPaths): void {
  try {
    fs.writeFileSync(
      path.join(paths.outputRoot, 'dossier.json'),
      buildDossier(paths.outputRoot, ENTRY_CAPS),
    );
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier stops at its first refusal; print every one, each path
    // with the cap it is over, and exit 1. The grader keeps a run's output
    // from you, so a local run is where you read this before you submit.
    console.error(refusalReport(paths.outputRoot, ENTRY_CAPS, err));
    process.exitCode = 1;
  }
}

function main(): void {
  const paths = resolvePaths();
  stageAssets(paths);
  writeDossier(paths);
}

main();
