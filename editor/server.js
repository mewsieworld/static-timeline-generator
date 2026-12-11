/*
 * Timeline editor — local server.
 *
 *   npm run editor
 *
 * Opens a visual editor at http://localhost:3030 that reads and writes src/_data/timeline.json,
 * and (unless started with --no-preview) also runs the Eleventy preview at http://localhost:8080
 * which rebuilds every time you save.
 *
 * Only listens on 127.0.0.1, so nothing is reachable from other machines.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { ensureContent } = require('../scripts/setup');
const { checkUnique, describeChanges } = require('../scripts/entries');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DATA_FILE = path.join(SRC, '_data', 'timeline.json');
const PUBLIC = path.join(__dirname, 'public');
const BACKUPS = path.join(__dirname, 'backups');
const FA = path.join(ROOT, 'node_modules', '@fortawesome', 'fontawesome-free');
const PORT = Number(process.env.EDITOR_PORT) || 3030;
const PREVIEW_PORT = Number(process.env.PREVIEW_PORT) || 8080;
const WITH_PREVIEW = !process.argv.includes('--no-preview');

const UPLOAD_DIRS = {
  sources: { dir: path.join(SRC, 'sources'), url: 'sources/' },
  images: { dir: path.join(SRC, 'img', 'uploads'), url: 'img/uploads/' },
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.opus': 'audio/opus',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

// ------------------------------------------------------------------------------- backups
function backupOnStart() {
  if (!fs.existsSync(DATA_FILE)) return;
  fs.mkdirSync(BACKUPS, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(DATA_FILE, path.join(BACKUPS, `timeline-${stamp}.json`));
  // keep the 30 most recent
  const files = fs
    .readdirSync(BACKUPS)
    .filter((f) => f.startsWith('timeline-') && f.endsWith('.json'))
    .sort();
  files
    .slice(0, Math.max(0, files.length - 30))
    .forEach((f) => fs.unlinkSync(path.join(BACKUPS, f)));
}

// ------------------------------------------------------------------------------- icons
let iconCache = null;
function parseCategories(yml) {
  // Tiny parser for Font Awesome's categories.yml (key: / label: / icons: - name)
  const cats = [];
  let current = null;
  let inIcons = false;
  yml.split(/\r?\n/).forEach((line) => {
    let m;
    if ((m = line.match(/^([^\s#][^:]*):\s*$/))) {
      current = { id: m[1], label: m[1], icons: [] };
      cats.push(current);
      inIcons = false;
    } else if (current && (m = line.match(/^\s{2}label:\s*(.+)$/))) {
      current.label = m[1].replace(/^['"]|['"]$/g, '');
      inIcons = false;
    } else if (current && /^\s{2}icons:\s*$/.test(line)) {
      inIcons = true;
    } else if (current && inIcons && (m = line.match(/^\s+-\s*(.+)$/))) {
      current.icons.push(m[1].trim().replace(/^['"]|['"]$/g, ''));
    }
  });
  return cats;
}

function buildIconIndex() {
  if (iconCache) return iconCache;
  const families = JSON.parse(
    fs.readFileSync(path.join(FA, 'metadata', 'icon-families.json'), 'utf8'),
  );
  const icons = [];
  Object.keys(families).forEach((name) => {
    const meta = families[name];
    const free = (meta.familyStylesByLicense && meta.familyStylesByLicense.free) || [];
    const styles = free.filter((f) => f.family === 'classic').map((f) => f.style);
    if (!styles.length) return;
    icons.push({
      n: name,
      l: meta.label || name,
      t: ((meta.search && meta.search.terms) || []).join(' '),
      s: styles, // solid | regular | brands
    });
  });
  icons.sort((a, b) => a.n.localeCompare(b.n));
  let categories = [];
  try {
    categories = parseCategories(
      fs.readFileSync(path.join(FA, 'metadata', 'categories.yml'), 'utf8'),
    )
      .map((c) => ({ id: c.id, label: c.label, icons: c.icons }))
      .filter((c) => c.icons.length);
  } catch {
    // categories are optional
  }
  iconCache = JSON.stringify({ icons, categories });
  return iconCache;
}

// ------------------------------------------------------------------------------- helpers
function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj));
}

// Serves a file from `base`, refusing anything that escapes it. Supports Range for audio/video.
function serveFile(req, res, base, rel) {
  let decoded;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    return send(res, 400, 'Bad path', 'text/plain');
  }
  const file = path.resolve(base, '.' + path.sep + decoded);
  if (file !== base && !file.startsWith(base + path.sep))
    return send(res, 403, 'Forbidden', 'text/plain');
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found', 'text/plain');
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
    if (range) {
      const start = range[1] ? parseInt(range[1], 10) : 0;
      const end = range[2] ? parseInt(range[2], 10) : stat.size - 1;
      if (start >= stat.size || end >= stat.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
      });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(file).pipe(res);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Request too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeFileName(name) {
  const ext = path
    .extname(name)
    .toLowerCase()
    .replace(/[^.a-z0-9]/g, '');
  const stem = path
    .basename(name, path.extname(name))
    .normalize('NFKD')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
  return (stem || 'file') + ext;
}

function uniquePath(dir, name) {
  const ext = path.extname(name);
  const stem = path.basename(name, ext);
  let candidate = name;
  let i = 2;
  while (fs.existsSync(path.join(dir, candidate))) candidate = `${stem}-${i++}${ext}`;
  return candidate;
}

function validateData(data) {
  if (!data || typeof data !== 'object') return 'Data must be an object';
  if (!Array.isArray(data.entries)) return 'entries must be an array';
  if (!Array.isArray(data.tags)) return 'tags must be an array';
  if (!data.settings || typeof data.settings !== 'object') return 'settings must be an object';
  for (const e of data.entries) {
    if ((e.categories || []).some((c) => String(c).includes(',')))
      return `Tags may not contain commas (entry "${e.id}")`;
  }
  return null;
}

// ------------------------------------------------------------------------------- server
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  try {
    // --- API
    if (p === '/api/data' && req.method === 'GET') {
      // Repair duplicate/missing IDs on the way in; the editor shows what changed and saves it.
      const report = checkUnique(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
      return sendJson(
        res,
        200,
        Object.assign({}, report.data, { _fixes: describeChanges(report) }),
      );
    }
    if (p === '/api/data' && req.method === 'PUT') {
      const body = await readBody(req, 50 * 1024 * 1024);
      const data = JSON.parse(body);
      const problem = validateData(data);
      if (problem) return sendJson(res, 400, { error: problem });
      // Primary-key rule: every entry is saved with its own unique ID. Exact copies are dropped
      // and shared IDs are renumbered in date order (cat, cat-2, cat-3...).
      const report = checkUnique(data);
      delete report.data._fixes;
      const tmp = DATA_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(report.data, null, 2) + '\n', 'utf8');
      fs.renameSync(tmp, DATA_FILE); // atomic-ish: never leaves a half-written file
      return sendJson(res, 200, {
        ok: true,
        savedAt: new Date().toISOString(),
        fixes: describeChanges(report),
      });
    }
    if (p === '/api/icons') {
      return send(res, 200, buildIconIndex());
    }
    if (p === '/api/config') {
      return sendJson(res, 200, {
        previewUrl: WITH_PREVIEW ? `http://localhost:${PREVIEW_PORT}/` : null,
      });
    }
    if (p === '/api/upload' && req.method === 'POST') {
      const kind = UPLOAD_DIRS[url.searchParams.get('kind')];
      if (!kind) return sendJson(res, 400, { error: 'Unknown upload kind' });
      fs.mkdirSync(kind.dir, { recursive: true });
      const name = uniquePath(kind.dir, safeFileName(url.searchParams.get('name') || 'file'));
      const dest = path.join(kind.dir, name);
      const out = fs.createWriteStream(dest);
      req.pipe(out);
      out.on('finish', () => sendJson(res, 200, { path: kind.url + name, name }));
      out.on('error', (e) => sendJson(res, 500, { error: e.message }));
      req.on('aborted', () => {
        out.destroy();
        fs.unlink(dest, () => {});
      });
      return;
    }
    if (p === '/api/uploads') {
      // list previously uploaded files so they can be re-used
      const kind = UPLOAD_DIRS[url.searchParams.get('kind')];
      if (!kind) return sendJson(res, 400, { error: 'Unknown upload kind' });
      // Includes subfolders (sources/1998/report.pdf); skips hidden files such as .gitkeep.
      const files = [];
      const walk = (dir, prefix) => {
        if (!fs.existsSync(dir)) return;
        fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
          if (d.name.startsWith('.')) return;
          if (d.isDirectory()) walk(path.join(dir, d.name), prefix + d.name + '/');
          else if (d.isFile()) files.push(kind.url + prefix + d.name);
        });
      };
      walk(kind.dir, '');
      files.sort();
      return sendJson(res, 200, { files });
    }

    // --- Static
    if (p.startsWith('/src/')) return serveFile(req, res, SRC, p.slice('/src/'.length));
    if (p.startsWith('/fa/')) return serveFile(req, res, FA, p.slice('/fa/'.length));
    // The ID rules, shared with the editor page so it follows exactly the same rules.
    if (p === '/shared/entries.js') {
      return serveFile(req, res, path.join(ROOT, 'scripts'), 'entries.js');
    }
    if (p === '/') return serveFile(req, res, PUBLIC, 'index.html');
    return serveFile(req, res, PUBLIC, p.slice(1));
  } catch (e) {
    return sendJson(res, 500, { error: e.message });
  }
});

ensureContent(); // first run: create the data file etc. from templates/ if missing
backupOnStart();
server.listen(PORT, '127.0.0.1', () => {
  console.log('');
  console.log(`  Timeline editor:  http://localhost:${PORT}/`);
  if (WITH_PREVIEW)
    console.log(`  Live preview:     http://localhost:${PREVIEW_PORT}/  (rebuilds when you save)`);
  console.log(`  Data file:        ${path.relative(ROOT, DATA_FILE)}`);
  console.log('  Press Ctrl+C to stop.');
  console.log('');
});

if (WITH_PREVIEW) {
  const eleventy = path.join(ROOT, 'node_modules', '@11ty', 'eleventy', 'cmd.cjs');
  const child = spawn(
    process.execPath,
    [eleventy, '--serve', '--quiet', `--port=${PREVIEW_PORT}`],
    {
      cwd: ROOT,
      stdio: ['ignore', 'inherit', 'inherit'],
    },
  );
  const stop = () => {
    child.kill();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', (code) => {
    if (code) console.log(`  (preview server exited with code ${code})`);
  });
}
