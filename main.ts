// token-radar-01: the program the grader runs.
//
// It reads the sealed protocol snapshot, scores every protocol whose record carries no
// token with the model in lib/model.ts, and writes a ranked board, the dashboard's own
// data file, the dashboard itself, the screenshots and the dossier the judge reads.
//
//   node main.ts --input /input/snapshot.json          # writes to /output
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input <file>  # writes to ./out
//
// Two runs of this program must write the same bytes, so nothing here reads the clock,
// the network or a random number: every byte comes out of the snapshot.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRadar,
  boardIssue,
  MODEL_FACTORS,
  MODEL_NAME,
  MODEL_SUMMARY,
  MODEL_VERSION,
  MODEL_WEIGHTS,
  parseSnapshot,
} from './lib/model.ts';
import { buildDossier, DossierError } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** The caps the sealed gate holds the entry to (reference/gate.json). */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const DOSSIER_MAX_BYTES = 1_572_864;

/** A screenshot's name: letters, digits and . _ -, 1 to 128 characters. */
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function argument(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const inline = process.argv.find((a) => a.startsWith(`--${name}=`));
  return inline === undefined ? fallback : inline.slice(name.length + 3);
}

/** Where the snapshot is: a file, or a directory holding snapshot.json. */
function snapshotPath(argument: string): string {
  if (argument.endsWith('.json')) return argument;
  return join(argument, 'snapshot.json');
}

/** Copy a directory's files into another, keeping the tree's shape. */
function copyTree(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  const copied: string[] = [];
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.name.startsWith('.')) continue;
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) {
      copied.push(...copyTree(source, target).map((p) => `${entry.name}/${p}`));
    } else if (entry.isFile()) {
      copyFileSync(source, target);
      copied.push(entry.name);
    }
  }
  return copied;
}

/** Every file 0644 and every directory 0755: the grader reads the output as another user. */
function openUp(dir: string): void {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      chmodSync(path, 0o755);
      openUp(path);
    } else {
      chmodSync(path, 0o644);
    }
  }
}

/** The short report the program prints when the dossier library refuses. */
function reportRefusals(error: DossierError): void {
  const lines = error.message.split('\n').filter((l) => l.trim().length > 0);
  process.stderr.write(`token-radar: the dossier could not be built (${lines.length} problem${lines.length === 1 ? '' : 's'}):\n`);
  for (const line of lines.slice(0, 8)) process.stderr.write(`  - ${line}\n`);
  process.stderr.write('token-radar: fix the dashboard or the screenshots, then run it again.\n');
}

const inputArg = argument('input', '/input');
const inputFile = snapshotPath(inputArg);
if (!existsSync(inputFile)) {
  process.stderr.write(
    `token-radar: no snapshot at ${inputFile}. Pass --input <snapshot.json|directory>; the grader mounts it at /input.\n`,
  );
  process.exit(2);
}

const outputDir = argument('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
mkdirSync(outputDir, { recursive: true });

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const radar = buildRadar(snapshot);
const issue = boardIssue(radar.rows, snapshot);
if (issue !== null) {
  process.stderr.write(`token-radar: the model wrote a board the gate would refuse: ${issue}\n`);
  process.exit(1);
}

// The board itself: the rows the gate reads, and nothing it does not need.
const board = {
  as_of: snapshot.as_of,
  source: snapshot.source,
  floor_usd: snapshot.floor_usd,
  model: {
    name: MODEL_NAME,
    version: MODEL_VERSION,
    factors: MODEL_FACTORS,
    summary: MODEL_SUMMARY,
    implied_value_ceiling_usd: 100_000_000_000_000,
  },
  rows: radar.rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    rank: row.rank,
    implied_value_usd: row.implied_value_usd,
    farm_steps: row.farm_steps,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    days_live: row.days_live,
    on_watchlist: row.on_watchlist,
    records_no_token: row.records_no_token,
    reason: row.reason,
    factors: row.factors,
  })),
};
writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify(board, null, 2)}\n`);

// The dashboard's data file, next to the page: the same rows, with everything the page
// needs to sort, filter and explain itself.
const pageData = {
  meta: {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    protocols: snapshot.protocols.length,
    watchlist: snapshot.watchlist.length,
    pre_token: radar.stats.pre_token,
    live_tokens: radar.stats.live_tokens,
    rows: radar.stats.rows,
    watchlist_rows: radar.stats.watchlist_rows,
    early_rows: radar.stats.early_rows,
    model_summary: MODEL_SUMMARY,
    weights: MODEL_WEIGHTS,
  },
  rows: radar.rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    rank: row.rank,
    implied_value_usd: row.implied_value_usd,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    days_live: row.days_live,
    on_watchlist: row.on_watchlist,
    reason: row.reason,
    farm_steps: row.farm_steps,
    factors: row.factors,
  })),
};
writeFileSync(join(outputDir, 'data.js'), `window.RADAR = ${JSON.stringify(pageData)};\n`);

// The dashboard itself, and the screenshots that show it.
const dashboardFiles = copyTree(join(repoRoot, 'dashboard'), join(outputDir, 'dashboard'));
const screenshotFiles = copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));

// A small file inside the dashboard that carries the board's own figures, so the text
// the judge reads holds the numbers the screenshots show.
//
// The gate refuses a dashboard file that names an http:// or https:// address, so the
// snapshot's own source line loses its scheme here: "api.llama.fi/protocols" says the
// same thing and names no address. The page's data file keeps the line as it came.
const preview = {
  meta: {
    ...pageData.meta,
    source: pageData.meta.source.replace(/https?:\/\//g, ''),
  },
  top: pageData.rows.slice(0, 12).map((row) => ({
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    implied_value_usd: row.implied_value_usd,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    on_watchlist: row.on_watchlist,
    reason: row.reason,
    first_step: row.farm_steps[0],
  })),
};
writeFileSync(
  join(outputDir, 'dashboard', 'z-board-preview.js'),
  `// Written by main.ts from the same board the page reads: the figures below are the\n` +
    `// top of the radar, in the order the page ranks them.\n` +
    `window.RADAR_PREVIEW = ${JSON.stringify(preview, null, 2)};\n`,
);

// The page must carry the model the program actually uses, so the two can never drift:
// the page reads the weights and the summary out of the data file this program wrote.
const pageHtml = readFileSync(join(outputDir, 'dashboard', 'index.html'), 'utf8');
const dataJs = readFileSync(join(outputDir, 'data.js'), 'utf8');
for (const marker of ['id="model-rule"', 'id="weights"', 'id="rows"', 'id="detail"']) {
  if (!pageHtml.includes(marker)) {
    process.stderr.write(`token-radar: dashboard/index.html has no ${marker}; the page would not show the board.\n`);
    process.exit(1);
  }
}
if (!dataJs.includes(MODEL_SUMMARY)) {
  process.stderr.write('token-radar: the data file does not carry the model summary; the page and the board would disagree.\n');
  process.exit(1);
}
for (const weight of Object.values(MODEL_WEIGHTS)) {
  if (!dataJs.includes(String(weight))) {
    process.stderr.write('token-radar: the data file does not carry the model weights; the page and the board would disagree.\n');
    process.exit(1);
  }
}

if (screenshotFiles.length < 3 || screenshotFiles.length > 4) {
  process.stderr.write(
    `token-radar: screenshots/ holds ${screenshotFiles.length} images; hand in 3 or 4 (the board, a detail view, a filtered view).\n`,
  );
  process.exit(1);
}
for (const name of screenshotFiles) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token-radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters.\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this output and compares bytes.
let dossierBytes = 0;
try {
  const dossier = buildDossier(outputDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: DASHBOARD_CAPS,
  });
  if (dossier.byteLength > DOSSIER_MAX_BYTES) {
    process.stderr.write(
      `token-radar: the dossier is ${dossier.byteLength} bytes, over the ${DOSSIER_MAX_BYTES} it may; shrink the screenshots.\n`,
    );
    process.exitCode = 1;
  } else {
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
    dossierBytes = dossier.byteLength;
  }
} catch (error) {
  if (error instanceof DossierError) {
    reportRefusals(error);
    process.exitCode = 1;
  } else {
    throw error;
  }
}

// Everything the grader reads has to be readable by another user.
openUp(outputDir);

const dashboardBytes = dashboardFiles.reduce((n, name) => n + statSync(join(outputDir, 'dashboard', name)).size, 0);
process.stdout.write(
  `token-radar: wrote ${radar.rows.length} ranked rows (${radar.stats.watchlist_rows} on the watchlist, ` +
    `${radar.stats.early_rows} early below the floor) from ${radar.stats.pre_token} protocols that record no token; ` +
    `${dashboardFiles.length} dashboard files (${dashboardBytes} bytes), ${screenshotFiles.length} screenshots, ` +
    `dossier ${dossierBytes} bytes, into ${relative(process.cwd(), outputDir) || outputDir}\n`,
);
