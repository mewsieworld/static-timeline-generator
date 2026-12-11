const fs = require('fs');
const path = require('path');
const sass = require('sass');
const postcss = require('postcss');
const autoprefixer = require('autoprefixer');
const ejs = require('ejs');
const ejsPlugin = require('@11ty/eleventy-plugin-ejs');
const { ensureContent } = require('./scripts/setup');

// First run on a fresh copy: create the data file etc. from templates/ if they're missing.
ensureContent();

const FA = 'node_modules/@fortawesome/fontawesome-free';

module.exports = function (eleventyConfig) {
  // Eleventy normally skips anything listed in .gitignore. The PRIVATE CONTENT section there lists
  // your timeline data and uploaded documents, which must still be built and watched.
  eleventyConfig.setUseGitIgnore(false);

  // EJS templates (moved out of Eleventy's core in v3). Use the project's own, current `ejs`.
  eleventyConfig.addPlugin(ejsPlugin, { eleventyLibraryOverride: ejs });

  // Sass (.sass indented syntax) -> CSS, with vendor prefixes added by autoprefixer.
  // Files starting with "_" are partials: they're only used by other stylesheets.
  eleventyConfig.addTemplateFormats('sass');
  eleventyConfig.addExtension('sass', {
    outputFileExtension: 'css',
    useLayouts: false,
    // Always recompile: otherwise a change to a partial (like _features.sass) can be served stale.
    compileOptions: { cache: false },
    compile: async function (inputContent, inputPath) {
      const parsed = path.parse(inputPath);
      if (parsed.name.startsWith('_')) return;
      const result = sass.compileString(inputContent, {
        syntax: 'indented',
        loadPaths: [parsed.dir],
        style: 'expanded',
      });
      this.addDependencies(inputPath, result.loadedUrls);
      return async () => {
        const prefixed = await postcss([autoprefixer]).process(result.css, { from: undefined });
        return prefixed.css;
      };
    },
  });

  eleventyConfig.addPassthroughCopy('src/css/*.css');
  eleventyConfig.addPassthroughCopy('src/js');
  eleventyConfig.addPassthroughCopy('src/img');
  // Source documents (PDFs, scans, audio, video) uploaded through the editor.
  eleventyConfig.addPassthroughCopy('src/sources');
  // Self-hosted Font Awesome.
  eleventyConfig.addPassthroughCopy({
    [`${FA}/css/all.min.css`]: 'vendor/fontawesome/css/all.min.css',
    [`${FA}/webfonts`]: 'vendor/fontawesome/webfonts',
  });
  // The editor writes timeline.json; make sure --serve rebuilds when it changes.
  eleventyConfig.addWatchTarget('./src/_data/timeline.json');

  // GitHub Pages runs sites through Jekyll unless this empty file is present; with it, _site is
  // served exactly as built. Other hosts ignore it.
  eleventyConfig.on('eleventy.after', ({ dir }) => {
    fs.writeFileSync(path.join(dir.output, '.nojekyll'), '');
    // The .gitkeep placeholders only keep the empty folders in git; the website doesn't need them.
    ['sources', 'img/uploads'].forEach((sub) =>
      fs.rmSync(path.join(dir.output, sub, '.gitkeep'), { force: true }),
    );
  });

  return {
    dir: {
      input: 'src',
    },
  };
};
