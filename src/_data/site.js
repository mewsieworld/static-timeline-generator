/*
 * Timeline content is stored in src/_data/timeline.json. This file turns it into the `site` data
 * the templates use (named `site` because Eleventy reserves the name `content`).
 *
 * The easiest way to edit it is the visual editor:   npm run editor
 * (You can also edit timeline.json by hand — it follows the same fields described in the README.)
 *
 * Entries can be added in ANY order: they are sorted by date/datetime when the site is built.
 */
const fs = require('fs');
const path = require('path');
const moment = require('moment');
const { checkUnique, describeChanges } = require('../../scripts/entries');

const utilities = require('./utilities');

const DATA_FILE = path.join(__dirname, 'timeline.json');

// ---------------------------------------------------------------------------------------------
const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

const entryTime = (entry) => {
  const m = moment(entry.datetime || entry.date);
  return m.isValid() ? m.valueOf() : null;
};

const sortEntries = (entries, direction) => {
  const dir = direction === 'desc' ? -1 : 1;
  return entries
    .map((entry, index) => ({ entry, index, time: entryTime(entry) }))
    .sort((a, b) => {
      // Entries with missing/invalid dates always go to the end.
      if (a.time === null && b.time === null) return a.index - b.index;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      if (a.time !== b.time) return (a.time - b.time) * dir;
      return a.index - b.index; // keep insertion order for identical dates
    })
    .map((item) => item.entry);
};

const prepareEntry = (entry) => {
  const categories = (entry.categories || []).filter((c) => typeof c === 'string' && c.length);
  const prepared = Object.assign({}, entry, {
    categories,
    categoriesString: categories.join(','),
    faprefix: entry.faprefix || 'fas',
  });
  if (entry.color && HEX_COLOR.test(entry.color)) {
    prepared.colorClass = 'custom';
    prepared.colorStyle = 'background-color: ' + entry.color + ';';
  } else {
    prepared.colorClass = entry.color || 'grey';
    prepared.colorStyle = '';
  }
  return prepared;
};

// Sources that cite another entry ({ type: 'entry', src: '<that entry\'s id>' }) get the target's
// real id, title and date filled in, so the template can show them and the popup can preview it.
// Citations of entries that no longer exist are left out (the build log warns about them).
const stripHtml = (html) =>
  String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const resolveEntrySources = (entries) => {
  const byId = new Map(entries.map((e) => [String(e.id).trim().toLowerCase(), e]));
  return entries.map((entry) => {
    if (!Array.isArray(entry.sources)) return entry;
    const sources = [];
    entry.sources.forEach((source) => {
      if (!source || source.type !== 'entry') return sources.push(source);
      const target = byId.get(
        String(source.src || '')
          .trim()
          .toLowerCase(),
      );
      if (!target || target === entry) return;
      sources.push(
        Object.assign({}, source, {
          src: '#' + target.id,
          entryId: target.id,
          entryTitle: stripHtml(target.title) || 'Untitled entry',
          entryDate: utilities.humanizeDate(target.datetime, target.date),
        }),
      );
    });
    return Object.assign({}, entry, { sources });
  });
};

// Builds [{ name: 'Group', tags: [{ name, count }] }], keeping the order tags were defined in the
// editor. Tags used on entries but missing from the registry land in an "Other" group. Tags that
// no entry uses are skipped so readers never see a filter that matches nothing.
const buildTagGroups = (entries, tagRegistry) => {
  const counts = new Map();
  entries.forEach((entry) =>
    entry.categories.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)),
  );

  const groups = [];
  const groupByName = new Map();
  const placed = new Set();
  const addTo = (groupName, tagName) => {
    if (placed.has(tagName) || !counts.has(tagName)) return;
    if (!groupByName.has(groupName)) {
      const group = { name: groupName, tags: [] };
      groupByName.set(groupName, group);
      groups.push(group);
    }
    groupByName.get(groupName).tags.push({ name: tagName, count: counts.get(tagName) });
    placed.add(tagName);
  };

  tagRegistry.forEach((tag) => addTo(tag.group || '', tag.name));
  [...counts.keys()].sort((a, b) => a.localeCompare(b)).forEach((tag) => addTo('', tag));

  // Ungrouped tags go last, labelled "Other" only if there are real groups too.
  groups.sort((a, b) => (a.name === '') - (b.name === ''));
  const hasNamedGroups = groups.some((g) => g.name !== '');
  groups.forEach((g) => {
    if (g.name === '' && hasNamedGroups) g.name = 'Other';
  });
  return groups;
};

// Exported as a function so Eleventy calls it on every build: the data file is read fresh each
// time, which is how `eleventy --serve` (and the editor's live preview) picks up saved changes.
module.exports = function () {
  const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

  // Every entry gets a unique ID, like a primary key: exact copies are dropped, and entries that
  // share an ID are renumbered in date order (cat, cat-2, cat-3...). See scripts/entries.js.
  const report = checkUnique(raw);
  describeChanges(report).forEach((line) => console.warn('[timeline] ' + line));
  const data = report.data;
  const settings = data.settings || {};
  const tagRegistry = Array.isArray(data.tags) ? data.tags : [];
  const rawEntries = Array.isArray(data.entries) ? data.entries : [];

  const entries = resolveEntrySources(
    sortEntries(rawEntries.map(prepareEntry), settings.sortDirection),
  );
  const tagGroups = buildTagGroups(entries, tagRegistry);

  return {
    header: settings.header || '',
    footer: settings.footer || '',
    showMirrorLinks: settings.showMirrorLinks !== false,
    entries,
    tagGroups,
    filters: tagGroups.reduce((all, g) => all.concat(g.tags.map((t) => t.name)), []),
    head: {
      title: settings.pageTitle || 'Timeline',
      description: settings.pageDescription || '',
      author: settings.pageAuthor || '',
    },
  };
};
