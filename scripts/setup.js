/*
 * First-run setup.
 *
 * Your own timeline content (the data file, uploaded documents and images, and the built site)
 * is kept out of git by the "Private content" section of .gitignore, so a fresh copy of this
 * project won't have it. This creates anything that's missing from the templates in
 * `templates/`. Existing files are never overwritten.
 *
 * It runs automatically when you start the editor (`npm run editor`) and on every build
 * (`npm run build` / `npm run serve`). You can also run it on its own: `npm run setup`.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATES = path.join(ROOT, 'templates');

// [file to create, template it comes from (null = empty placeholder)]
const FILES = [
  ['src/_data/timeline.json', 'timeline.json'],
  // Keep these folders in git while what's inside them stays private (see .gitignore).
  ['src/sources/.gitkeep', null], // your source documents: PDFs, scans, audio, video
  ['src/img/uploads/.gitkeep', null], // images shown inside entries
  ['_site/.gitkeep', null], // the finished website
];

// Folders the editor and build expect to exist.
const FOLDERS = ['src/sources', 'src/img/uploads', '_site'];

function ensureContent({ quiet = false } = {}) {
  const created = [];

  FOLDERS.forEach((rel) => {
    const dir = path.join(ROOT, rel);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      created.push(rel + '/');
    }
  });

  FILES.forEach(([rel, template]) => {
    const dest = path.join(ROOT, rel);
    if (fs.existsSync(dest)) return;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (template === null) {
      fs.writeFileSync(dest, '', { flag: 'wx' });
      created.push(rel);
      return;
    }
    const src = path.join(TEMPLATES, template);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing template ${path.relative(ROOT, src)} — cannot create ${rel}`);
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest, fs.constants.COPYFILE_EXCL); // never overwrite
    created.push(rel);
  });

  if (created.length && !quiet) {
    console.log('[setup] Created from templates: ' + created.join(', '));
  }
  return created;
}

// What ensureContent() would create, without creating anything.
function missingContent() {
  return FOLDERS.filter((rel) => !fs.existsSync(path.join(ROOT, rel)))
    .map((rel) => rel + '/')
    .concat(FILES.map(([rel]) => rel).filter((rel) => !fs.existsSync(path.join(ROOT, rel))));
}

module.exports = { ensureContent, missingContent };

if (require.main === module) {
  // --check: just list what's missing (one per line), used by 0.Prequisites.bat.
  if (process.argv.includes('--check')) {
    missingContent().forEach((rel) => console.log(rel));
    process.exit(0);
  }
  const created = ensureContent();
  if (!created.length) console.log('[setup] Everything is already in place — nothing to create.');
}
