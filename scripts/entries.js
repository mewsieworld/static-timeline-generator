/*
 * Entry ID rules for timeline data — like a primary key in a database, but self-repairing.
 *
 * - Every entry gets a unique `id` (compared ignoring case, so "Cat" and "cat" are the same).
 * - An entry with no id gets one made from KEY WORDS in the first sentence of its text (or its
 *   title, if it has no text), numbered from 1:
 *       "Justin Cake opened a bakery downtown."     -> justin-cake-1
 *       "The big parade marched through town."     -> big-parade-1
 *   Names (two or more capitalized words in a row) win; otherwise the first two meaningful words
 *   are used, skipping filler words like "the", "was", "of".
 * - An exact copy of another entry (same id AND same content) is dropped; the first is kept.
 * - When different entries share an id, the earliest-dated one keeps it and the others are
 *   renumbered in date order with the next free number in that id's series:
 *       cat, cat  ->  cat, cat-2          cat, cat-1, cat, cat  ->  cat, cat-1, cat-2, cat-3
 *   "cat1", "cat-1", "cat.1" and "cat_1" all count as members of the "cat" series (a bare "cat"
 *   counts as number 1), so a new number is always higher than any already in use.
 * - Tags are de-duplicated too: in the tag list, and within each entry.
 *
 * IDs only name each entry's link anchor (#cat-2); the timeline and editor are always ordered
 * by date.
 *
 * This one file is used everywhere, so the rules can't drift apart: by the site build
 * (src/_data/site.js), the build log (scripts/build.js), the editor server (editor/server.js) and,
 * in the browser, by the editor page itself (served at /shared/entries.js as `TimelineIds`).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TimelineIds = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ------------------------------------------------------------------------------- helpers
  // JSON with object keys sorted, so two entries with the same content always compare equal.
  // Keys starting with "_" (the editor's internal bookkeeping) are ignored.
  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') {
      return (
        '{' +
        Object.keys(value)
          .filter((k) => value[k] !== undefined && k.charAt(0) !== '_')
          .sort()
          .map((k) => JSON.stringify(k) + ':' + canonical(value[k]))
          .join(',') +
        '}'
      );
    }
    return JSON.stringify(value);
  }

  const idKey = (id) => String(id).trim().toLowerCase();
  const hasId = (entry) =>
    !!entry && entry.id !== undefined && entry.id !== null && String(entry.id).trim() !== '';

  const uniqueStrings = (list) => {
    const seen = new Set();
    return (list || []).filter((s) => {
      if (seen.has(s)) return false;
      seen.add(s);
      return true;
    });
  };

  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  // Plain text from HTML: tags removed, common entities decoded, spaces tidied.
  function plainText(html) {
    return String(html || '')
      .replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, '. ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&(quot|#34);/g, '"')
      .replace(/&(apos|#39|rsquo|lsquo);/g, "'")
      .replace(/&[a-z0-9#]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ------------------------------------------------------------------------------- series
  // "cat-3" -> "cat", "cat.1" -> "cat", "cat1" -> "cat", "cat" -> "cat"
  function seriesBase(id) {
    const m = String(id)
      .trim()
      .match(/^(.*?)[-._]?\d+$/);
    return m && m[1] ? m[1] : String(id).trim();
  }

  /**
   * The next unused id in `wanted`'s series, given the ids already taken (any case).
   * `firstNumber` is the lowest number to hand out (2 for "cat" -> "cat-2"; 1 for generated ids).
   *   nextFreeId('cat', ['cat'])               -> 'cat-2'
   *   nextFreeId('cat', ['cat', 'cat-1'])      -> 'cat-2'
   *   nextFreeId('cat', ['cat', 'cat.4'])      -> 'cat-5'
   *   nextFreeId('justin-cake', [], 1)         -> 'justin-cake-1'
   */
  function nextFreeId(wanted, takenIds, firstNumber) {
    const base = seriesBase(wanted) || 'entry';
    const member = new RegExp('^' + escapeRegExp(base.toLowerCase()) + '(?:[-._]?(\\d+))?$');
    const taken = new Set();
    let highest = 0;
    for (const id of takenIds || []) {
      const key = idKey(id);
      taken.add(key);
      const m = key.match(member);
      if (m) highest = Math.max(highest, m[1] ? parseInt(m[1], 10) : 1);
    }
    let n = Math.max(highest + 1, firstNumber || 2);
    while (taken.has(idKey(base + '-' + n))) n += 1;
    return base + '-' + n;
  }

  // ------------------------------------------------------------------------------- key words
  const STOPWORDS = new Set(
    (
      'a an the and or but nor so yet for of in on at to from by with without within about ' +
      'above below over under into onto upon after before during since until till while as ' +
      'than that this these those there here it its is are was were be been being am do does ' +
      'did done doing has have had having will would shall should can could may might must ' +
      'not no yes i me my mine we us our ours you your yours he him his she her hers they them ' +
      'their theirs who whom whose which what when where why how all any each every both ' +
      'either neither some such more most other another same own only just also very too then ' +
      'once again further up down out off new old first last one two three many much few ' +
      'said says say according announced reported per via onto amid among around across ' +
      'because if though although however whether s t'
    ).split(' '),
  );
  // Abbreviations that end in a period but don't end a sentence.
  const ABBREVIATIONS = new Set(
    'mr mrs ms dr prof st jr sr vs etc inc ltd co corp gen sen rep gov lt col capt sgt mt ft no fig approx dept est e.g i.e u.s u.k a.m p.m'.split(
      ' ',
    ),
  );

  function firstSentence(text) {
    const re = /[.!?]+(?=\s|$)/g;
    let m;
    while ((m = re.exec(text))) {
      const before = text.slice(0, m.index);
      const lastWord = (before.match(/([A-Za-z.]+)$/) || ['', ''])[1].toLowerCase();
      const isAbbrev = ABBREVIATIONS.has(lastWord) || /^[a-z]$/.test(lastWord);
      if (!isAbbrev) return text.slice(0, m.index).trim();
    }
    return text.trim();
  }

  // Capitalized words that aren't names: dates and personal titles ("On March 3, Dr. Jane Smith").
  const NOT_NAMES = new Set(
    (
      'january february march april may june july august september october november december ' +
      'jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday ' +
      'friday saturday sunday mon tue tues wed thu thurs fri sat sun today yesterday tomorrow ' +
      'mr mrs ms mx dr prof sir dame lord lady sen rep gov pres president senator ' +
      'representative governor judge justice officer gen col lt capt sgt rev st saint'
    ).split(' '),
  );

  const isCapitalized = (w) => /^\p{Lu}/u.test(w);
  const isAcronym = (w) => w.length >= 2 && /^[\p{Lu}\p{N}]+$/u.test(w) && /\p{Lu}/u.test(w);
  const isStop = (w) => STOPWORDS.has(w.toLowerCase().replace(/['’]s$/, ''));
  const isNameWord = (w) => isCapitalized(w) && !isStop(w) && !NOT_NAMES.has(w.toLowerCase());

  /**
   * Key words for an entry, as a slug without a number: "justin-cake", "key-matter".
   * Uses the first sentence of the entry's text, or its title if it has no text.
   */
  function keywordBase(entry) {
    const body = plainText(entry && entry.body);
    const source = body || plainText(entry && entry.title);
    const sentence = firstSentence(source);
    const words = sentence.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];

    // 1. A name. Best: two or more capitalized words in a row ("Justin Cake", "Golden Gate").
    //    Next best: one capitalized word that isn't just the first word of the sentence
    //    ("Paris"), or an acronym ("NASA"). Months, weekdays and titles (Dr, Sen) never count.
    let run = [];
    let runStart = -1;
    const runs = [];
    words.forEach((w, i) => {
      const clean = w.replace(/['’]s$/i, '');
      if (isNameWord(clean)) {
        if (!run.length) runStart = i;
        run.push(clean);
      } else if (run.length) {
        runs.push({ words: run, start: runStart });
        run = [];
      }
    });
    if (run.length) runs.push({ words: run, start: runStart });
    const name =
      runs.find((r) => r.words.length >= 2) ||
      runs.find((r) => r.start > 0 || isAcronym(r.words[0]));
    let chosen = name ? name.words.slice(0, 3) : null;

    // 2. Otherwise the first two meaningful words, e.g. "key matter".
    if (!chosen) {
      chosen = words
        .map((w) => w.replace(/['’]s$/i, ''))
        .filter((w) => !isStop(w) && (w.length >= 3 || /^\d+$/.test(w)))
        .slice(0, 2);
    }

    const slug = slugify(chosen.join(' ')).slice(0, 40).replace(/-+$/, '');
    return slug || 'entry';
  }

  /** A brand-new unique id for an entry from its key words: "justin-cake-1", "justin-cake-2"... */
  function generateId(entry, takenIds) {
    return nextFreeId(keywordBase(entry), takenIds, 1);
  }

  /** True if `id` looks like one generateId would make for this entry (e.g. "justin-cake-3"). */
  function isGeneratedId(entry, id) {
    if (!id) return true;
    const base = keywordBase(entry);
    return new RegExp('^' + escapeRegExp(base) + '-\\d+$').test(String(id).toLowerCase());
  }

  // ------------------------------------------------------------------------------- checking
  // Sort key for date order; undated entries come last, then original file order.
  function dateValue(entry) {
    const v = (entry && (entry.datetime || entry.date)) || '';
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
    const t = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : Date.parse(v);
    return isNaN(t) ? Infinity : t;
  }

  /**
   * Checks the timeline data and returns a repaired copy plus a report of what changed:
   * {
   *   data,      // repaired data: unique ids, exact copies removed, tags de-duplicated
   *   removed,   // [{ id, index }]         exact duplicate entries that were dropped
   *   renamed,   // [{ from, to, title }]   entries given a new id (from is '' when it had none)
   *   changed    // true when anything above happened
   * }
   * The input is not modified.
   */
  function checkUnique(input) {
    const data = Object.assign({}, input);
    const source = Array.isArray(input.entries) ? input.entries : [];

    // 1. Drop exact copies (identical content, including the id), keeping the first.
    const removed = [];
    const seenForms = new Set();
    const entries = [];
    source.forEach((entry, index) => {
      const form = canonical(entry);
      if (hasId(entry) && seenForms.has(form)) {
        removed.push({ id: entry.id, index });
        return;
      }
      seenForms.add(form);
      entries.push(
        entry && typeof entry === 'object'
          ? Object.assign(
              {},
              entry,
              Array.isArray(entry.categories)
                ? { categories: uniqueStrings(entry.categories) }
                : {},
            )
          : entry,
      );
    });

    // 2. In date order, the first entry to use an id keeps it; the rest wait for a new one.
    const order = entries
      .map((entry, i) => ({ entry, i, t: dateValue(entry) }))
      .sort((a, b) => a.t - b.t || a.i - b.i);
    const claimed = new Set();
    const takenIds = [];
    const waiting = [];
    order.forEach(({ entry }) => {
      if (!entry || typeof entry !== 'object') return;
      if (hasId(entry) && !claimed.has(idKey(entry.id))) {
        claimed.add(idKey(entry.id));
        takenIds.push(entry.id);
      } else {
        waiting.push(entry);
      }
    });

    // 3. Still in date order: entries without an id get one from their key words; entries whose
    //    id was taken get the next free number in that id's series.
    const renamed = [];
    waiting.forEach((entry) => {
      const from = hasId(entry) ? String(entry.id) : '';
      const to = from ? nextFreeId(from, takenIds) : generateId(entry, takenIds);
      entry.id = to;
      claimed.add(idKey(to));
      takenIds.push(to);
      renamed.push({ from, to, title: entry.title || '' });
    });

    data.entries = entries;

    if (Array.isArray(input.tags)) {
      const names = new Set();
      data.tags = input.tags.filter((t) => {
        if (!t || names.has(t.name)) return false;
        names.add(t.name);
        return true;
      });
    }

    return { data, removed, renamed, changed: removed.length > 0 || renamed.length > 0 };
  }

  // One readable line per change, for logs and messages.
  function describeChanges(report) {
    const lines = [];
    report.removed.forEach((r) =>
      lines.push(`Removed an exact duplicate of entry "${r.id}" (entry #${r.index + 1}).`),
    );
    report.renamed.forEach((r) => {
      const name = r.title ? ` ("${plainText(r.title)}")` : '';
      lines.push(
        r.from
          ? `ID "${r.from}" was already taken, so this entry${name} is now "${r.to}".`
          : `An entry${name} had no ID, so it was given "${r.to}" from its key words.`,
      );
    });
    return lines;
  }

  return {
    checkUnique,
    describeChanges,
    nextFreeId,
    seriesBase,
    keywordBase,
    generateId,
    isGeneratedId,
    canonical,
  };
});
