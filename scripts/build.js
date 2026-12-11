/*
 * Builds the site with step-by-step progress messages (used by "2.Build Site.bat").
 *   node scripts/build.js
 * Same result as `npm run build`, just chattier.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ensureContent } = require('./setup');
const { checkUnique, describeChanges } = require('./entries');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, '_site');
const started = Date.now();

const step = (n, total, msg) => console.log(`\n[${n}/${total}] ${msg}`);
const info = (msg) => console.log('      ' + msg);
const warn = (msg) => console.log('      ! ' + msg);
const plural = (n, word, many) => `${n} ${n === 1 ? word : many || word + 's'}`;

function walk(dir) {
  let files = 0;
  let bytes = 0;
  if (!fs.existsSync(dir)) return { files, bytes };
  for (const name of fs.readdirSync(dir)) {
    if (name === '.gitkeep') continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      const sub = walk(p);
      files += sub.files;
      bytes += sub.bytes;
    } else {
      files += 1;
      bytes += st.size;
    }
  }
  return { files, bytes };
}

function formatBytes(b) {
  if (b < 1024) return b + ' B';
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1024 / 1024).toFixed(1) + ' MB';
}

const TOTAL = 4;

// 1. First-run files
step(1, TOTAL, 'Checking project files...');
const created = ensureContent({ quiet: true });
info(created.length ? 'Created from templates: ' + created.join(', ') : 'Everything is in place.');

// 2. Read the timeline and report on it
step(2, TOTAL, 'Reading your timeline...');
let data;
try {
  data = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', '_data', 'timeline.json'), 'utf8'));
} catch (e) {
  console.error('\nCould not read src/_data/timeline.json: ' + e.message);
  process.exit(1);
}
// Uniqueness (like a primary key): exact copies are dropped and shared IDs are renumbered in
// date order (cat, cat-2, cat-3...). The site uses the repaired IDs; opening the editor saves them.
const report = checkUnique(data);
describeChanges(report).forEach((line) => warn(line));
data = report.data;
info(
  report.changed
    ? 'Some IDs were added or fixed for this build (open the editor once to save them).'
    : 'Every entry has its own unique ID.',
);
const entries = data.entries || [];
const tags = new Set();
let sources = 0;
let missing = 0;
const ids = new Set(entries.map((e) => String(e.id).trim().toLowerCase()));
entries.forEach((e) => {
  (e.categories || []).forEach((c) => tags.add(c));
  (e.sources || []).forEach((s) => {
    sources += 1;
    if (s.type === 'entry') {
      // Cites another entry (previewed in the popup): that entry has to exist.
      if (
        !ids.has(
          String(s.src || '')
            .trim()
            .toLowerCase(),
        )
      ) {
        missing += 1;
        warn(`"${e.title || e.id}": cites entry "${s.src}", which doesn't exist (left out)`);
      }
      return;
    }
    if (s.src && !/^(https?:)?\/\//i.test(s.src) && !fs.existsSync(path.join(ROOT, 'src', s.src))) {
      missing += 1;
      warn(`"${e.title || e.id}": source file not found: ${s.src}`);
    }
  });
  if (!e.date && !e.datetime)
    warn(`"${e.title || e.id}" has no date (it will be placed at the end)`);
});
info(
  `${plural(entries.length, 'entry', 'entries')}, ${plural(tags.size, 'tag')}, ${plural(sources, 'source document')}`,
);
if (missing) warn(`${plural(missing, 'source')} missing — fix them in the editor.`);

// 3. Build
step(3, TOTAL, 'Generating the website (this usually takes a few seconds)...');
// Start from a clean slate so files you removed (an old PDF, say) don't linger in _site. Only
// what the build itself creates is removed; anything else you put in _site (a CNAME file for a
// custom domain, for example) is left alone.
const GENERATED = ['index.html', 'css', 'js', 'img', 'sources', 'vendor'];
GENERATED.forEach((name) => fs.rmSync(path.join(SITE, name), { recursive: true, force: true }));
const eleventy = path.join(ROOT, 'node_modules', '@11ty', 'eleventy', 'cmd.cjs');
const child = spawn(process.execPath, [eleventy], {
  cwd: ROOT,
  stdio: 'inherit',
  env: Object.assign({}, process.env, { BROWSERSLIST_IGNORE_OLD_DATA: '1' }),
});

child.on('exit', (code) => {
  if (code !== 0) {
    console.error(`\nThe build failed (exit code ${code}). See the messages above.`);
    process.exit(code || 1);
  }
  // 4. Summary
  step(4, TOTAL, 'Checking the result...');
  const out = walk(SITE);
  if (!fs.existsSync(path.join(SITE, 'index.html'))) {
    console.error('      The build finished but _site/index.html is missing.');
    process.exit(1);
  }
  info(`${plural(out.files, 'file')} (${formatBytes(out.bytes)}) in ${SITE}`);
  info(`Finished in ${((Date.now() - started) / 1000).toFixed(1)} seconds.`);
  info('The _site folder is your whole website, documents included: upload everything');
  info('inside it to your web host.');
});
