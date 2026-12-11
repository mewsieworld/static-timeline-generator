/*
 * Turns git's ignoring of the built website (_site) off and on. Used by
 * "3.Toggle_GitSiteIgnore.bat"; you can also run `npm run toggle-site-ignore`.
 *
 * By default .gitignore (in its PRIVATE CONTENT section) has:
 *     _site/*
 *     !_site/.gitkeep
 * so the built site is never committed by accident.
 *
 * - If those lines are there, they are taken out (a marker comment is left in their place), so
 *   git can see _site and you can commit and push it, e.g. to GitHub Pages.
 * - If they are not there, they are put back: where the marker is, otherwise just above the
 *   "end of PRIVATE CONTENT" line, otherwise at the end of the file.
 *
 * Only these lines are changed; everything else in .gitignore is left exactly as it was.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RULES = ['_site/*', '!_site/.gitkeep'];
const MARKER =
  '# _site/* and !_site/.gitkeep are switched off by 3.Toggle_GitSiteIgnore.bat (run it again to switch them back on)';

// Any active line that ignores the _site folder: _site, _site/, /_site/*, _site/** ...
const IGNORES_SITE = /^\/?_site(\/(\*{1,2})?)?$/;
const KEEPS_GITKEEP = /^!\/?_site\/\.gitkeep$/;

function toggle(file) {
  const exists = fs.existsSync(file);
  const text = exists ? fs.readFileSync(file, 'utf8') : '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.length ? text.split(/\r?\n/) : [];
  const trailingNewline = text.length === 0 || /\r?\n$/.test(text);
  if (trailingNewline && lines.length && lines[lines.length - 1] === '') lines.pop();

  const isRule = (line) => IGNORES_SITE.test(line.trim()) || KEEPS_GITKEEP.test(line.trim());
  const ignoring = lines.some((line) => IGNORES_SITE.test(line.trim()));

  let out;
  let nowIgnored;
  if (ignoring) {
    // Switch OFF: remove the rules, leaving one marker where the first one was.
    out = [];
    let marked = false;
    lines.forEach((line) => {
      if (isRule(line)) {
        if (!marked) out.push(MARKER);
        marked = true;
      } else {
        out.push(line);
      }
    });
    nowIgnored = false;
  } else {
    // Switch ON: put the rules back (dropping any stray "!_site/.gitkeep" first).
    out = lines.filter((line) => !KEEPS_GITKEEP.test(line.trim()));
    let at = out.indexOf(MARKER);
    if (at >= 0) {
      out.splice(at, 1, ...RULES);
    } else {
      at = out.findIndex((line) => /end of PRIVATE CONTENT/i.test(line));
      if (at >= 0) out.splice(at, 0, ...RULES);
      else {
        if (out.length && out[out.length - 1].trim() !== '') out.push('');
        out.push('# The built website (switched on by 3.Toggle_GitSiteIgnore.bat)', ...RULES);
      }
    }
    nowIgnored = true;
  }

  fs.writeFileSync(file, out.join(eol) + eol, 'utf8');
  return { nowIgnored, created: !exists };
}

if (require.main === module) {
  const fileArg = process.argv.indexOf('--file');
  const file =
    fileArg > 0 ? path.resolve(process.argv[fileArg + 1]) : path.join(ROOT, '.gitignore');
  const { nowIgnored } = toggle(file);
  console.log('');
  if (nowIgnored) {
    console.log('  The _site folder is IGNORED by git again (the default).');
    console.log('');
    console.log('  Your built website will not be committed from now on.');
    console.log('  Files from _site that you already committed stay in git until you remove');
    console.log('  them there; this only stops new changes from being picked up.');
  } else {
    console.log('  The _site folder is now ALLOWED in git.');
    console.log('');
    console.log('  To publish it on GitHub Pages:');
    console.log('    1. Build the site first (2.Build Site.bat).');
    console.log(
      '    2. Commit the _site folder:  git add _site  then  git commit -m "Update site"',
    );
    console.log('    3. Push it to the gh-pages branch:');
    console.log('         git subtree push --prefix _site origin gh-pages');
    console.log('');
    console.log('  Remember: _site contains every document in src/sources and every image in');
    console.log('  src/img, so they become public when you push it.');
    console.log('  Run 3.Toggle_GitSiteIgnore.bat again to ignore _site again.');
  }
  console.log('');
}

module.exports = { toggle, RULES, MARKER };
