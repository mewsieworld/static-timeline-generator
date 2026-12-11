/*
 * Removes everything that is downloaded or built, so the folder is back to a
 * clean copy of the project: packages (node_modules), the built website, logs,
 * leftover save files and OS clutter. All of it comes back by itself:
 * 1.Open Editor.bat and 2.Build Site.bat reinstall the packages by themselves
 * (exact versions, from package-lock.json), and 2.Build Site.bat rebuilds _site.
 * Node.js itself is not touched, so 0.Prequisites.bat isn't needed again.
 *
 * Never touched: your timeline (src/_data/timeline.json), your documents and
 * images (src/sources, src/img/uploads), the editor's automatic backups
 * (editor/backups), package-lock.json (it pins the exact package versions for
 * a clean reinstall), and files you added to _site yourself, such as CNAME.
 *
 *   node scripts/clean.js          remove them
 *   node scripts/clean.js --list   only list what would be removed (exit code
 *                                  0 = something to remove, 10 = already clean)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, '_site');

// Kept inside _site: the placeholder that keeps the folder in git, and the
// custom domain file for GitHub Pages.
const SITE_KEEP = new Set(['.gitkeep', 'CNAME']);
// Never searched for clutter (node_modules is removed as a whole anyway).
const SKIP_DIRS = new Set(['node_modules', '.git']);
const CLUTTER = [
  /^npm-debug\.log/,
  /\.log$/,
  /^\.DS_Store$/,
  /^Thumbs\.db$/i,
  /^desktop\.ini$/i,
  /^\.eslintcache$/,
];

function size(p) {
  let total = 0;
  const stack = [p];
  while (stack.length) {
    const cur = stack.pop();
    let st;
    try {
      st = fs.lstatSync(cur);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(cur)) stack.push(path.join(cur, name));
    } else total += st.size;
  }
  return total;
}

function human(bytes) {
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB'];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return n.toFixed(n < 10 ? 1 : 0) + ' ' + units[i];
}

function findClutter(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name) || full === SITE) continue;
      if (ent.name === '.cache') out.push({ path: full, why: 'build cache' });
      else findClutter(full, out);
    } else if (CLUTTER.some((re) => re.test(ent.name))) {
      out.push({ path: full, why: 'log or system clutter' });
    } else if (ent.name.endsWith('.tmp') && dir === path.join(ROOT, 'src', '_data')) {
      out.push({ path: full, why: 'unfinished editor save' });
    }
  }
}

function targets() {
  const out = [];
  const nm = path.join(ROOT, 'node_modules');
  if (fs.existsSync(nm)) {
    out.push({ path: nm, why: 'packages, reinstalled automatically' });
  }
  if (fs.existsSync(SITE)) {
    for (const name of fs.readdirSync(SITE)) {
      if (SITE_KEEP.has(name)) continue;
      out.push({
        path: path.join(SITE, name),
        why: 'built website, rebuilt by 2.Build Site.bat',
      });
    }
  }
  findClutter(ROOT, out);
  for (const t of out) t.size = size(t.path);
  return out;
}

function main() {
  const listOnly = process.argv.includes('--list');
  const list = targets();
  if (!list.length) {
    console.log('      Nothing to clean: the folder is already clean.');
    process.exitCode = 10;
    return;
  }
  const total = list.reduce((n, t) => n + t.size, 0);
  const width = Math.max(...list.map((t) => rel(t.path).length));
  if (listOnly) {
    for (const t of list) {
      console.log(`      ${rel(t.path).padEnd(width)}  ${human(t.size).padStart(7)}  ${t.why}`);
    }
    console.log(`      Total: ${human(total)}`);
    return;
  }
  let failed = 0;
  for (const t of list) {
    try {
      fs.rmSync(t.path, {
        recursive: true,
        force: true,
        maxRetries: 3,
        retryDelay: 200,
      });
      console.log(`      ${rel(t.path).padEnd(width)}  removed`);
    } catch (err) {
      failed++;
      console.log(`      ${rel(t.path).padEnd(width)}  COULD NOT REMOVE`);
      console.log(`        ${err.message}`);
    }
  }
  if (failed) {
    console.log('\n      Some items are in use. Close the editor and any open windows of the');
    console.log('      project (and its _site folder), then run this again.');
    process.exitCode = 1;
  } else {
    console.log(`\n      Freed ${human(total)}.`);
  }
}

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/') || '.';
}

if (require.main === module) main();

module.exports = { targets };
