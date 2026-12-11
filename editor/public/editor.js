/* global TimelineIds */
/* Timeline editor — browser side. Talks to editor/server.js. */
(function () {
  'use strict';

  // ============================================================== state
  var data = null; // { settings, tags, entries }
  var selectedKey = null;
  var dirty = false;
  var saveTimer = null;
  var saving = false;
  var keySeq = 0;
  var previewUrl = null;
  var iconData = null; // { icons, categories }

  var NAMED_COLORS = { green: '#59bf51', red: '#bf413e', grey: '#999999' };
  var PALETTE = [
    '#59bf51',
    '#bf413e',
    '#999999',
    '#2f80ed',
    '#9b51e0',
    '#f2994a',
    '#f2c94c',
    '#27ae60',
    '#eb5757',
    '#56ccf2',
    '#bb6bd9',
    '#4f4f4f',
    '#d35400',
    '#16a085',
    '#8e44ad',
    '#2c3e50',
  ];
  var SOURCE_TYPES = [
    ['auto', 'Detect automatically'],
    ['image', 'Image (zoomable)'],
    ['pdf', 'PDF'],
    ['audio', 'Audio'],
    ['video', 'Video file'],
    ['embed', 'YouTube / Vimeo'],
    ['link', 'Web page / link (opens in new tab)'],
    ['other', 'Other document / web page'],
  ];
  var TYPE_ICONS = {
    image: 'fa-file-image',
    pdf: 'fa-file-pdf',
    audio: 'fa-file-audio',
    video: 'fa-file-video',
    embed: 'fa-circle-play',
    link: 'fa-globe',
    entry: 'fa-timeline',
    other: 'fa-file-lines',
  };

  // ============================================================== helpers
  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function stripHtml(s) {
    var d = document.createElement('div');
    d.innerHTML = s || '';
    return (d.textContent || '').trim();
  }

  function slugify(s) {
    return (
      stripHtml(s)
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'entry'
    );
  }

  // Entry IDs work like a primary key: required, and unique (ignoring upper/lower case).
  function sameId(a, b) {
    return (
      String(a || '')
        .trim()
        .toLowerCase() ===
      String(b || '')
        .trim()
        .toLowerCase()
    );
  }

  function byKey(key) {
    return (
      data.entries.filter(function (e) {
        return e._key === key;
      })[0] || null
    );
  }

  // A source that cites another entry ({ type: 'entry', src: <its id> }) remembers that entry by
  // its internal key, so the citation survives the entry's ID changing; the current ID is written
  // when saving.
  function citedEntry(s) {
    if (s._ref !== undefined && s._ref !== null) return byKey(s._ref);
    return s.src ? idOwner(s.src) || null : null;
  }

  function linkCitations() {
    data.entries.forEach(function (e) {
      (e.sources || []).forEach(function (s) {
        if (s.type !== 'entry') return;
        var t = s.src ? idOwner(s.src) : null;
        s._ref = t ? t._key : null;
      });
    });
  }

  // Entries (other than `entry`) whose sources cite `entry`.
  function citingEntries(entry) {
    return data.entries.filter(function (x) {
      return (
        x !== entry &&
        (x.sources || []).some(function (s) {
          return s.type === 'entry' && citedEntry(s) === entry;
        })
      );
    });
  }

  function idOwner(id, exceptKey) {
    return data.entries.filter(function (e) {
      return e._key !== exceptKey && sameId(e.id, id);
    })[0];
  }

  // ID rules come from scripts/entries.js (loaded as TimelineIds), the same file the server and
  // the build use, so the editor always agrees with them.
  function takenIds(exceptKey) {
    return data.entries
      .filter(function (e) {
        return e._key !== exceptKey && e.id;
      })
      .map(function (e) {
        return e.id;
      });
  }

  // `base` if it's free; otherwise the next number in its series, higher than any already in
  // use: cat -> cat-2; with cat-1 around -> cat-2; with cat.3 around -> cat-4.
  function uniqueId(base, exceptKey) {
    base = String(base || '').trim() || 'entry';
    if (!idOwner(base, exceptKey)) return base;
    return TimelineIds.nextFreeId(base, takenIds(exceptKey));
  }

  // An ID made from key words in the entry's first sentence: justin-cake-1, key-matter-2...
  function autoId(e) {
    return TimelineIds.generateId(e, takenIds(e._key));
  }

  // While an entry's ID is automatic, keep it in step with its text/title as you type.
  function refreshAutoId(e) {
    if (!e._autoId) return;
    var next = autoId(e);
    if (next === e.id) return;
    e.id = next;
    var box = $('#f-id');
    if (box && current() === e) box.value = e.id;
  }

  // IDs used by more than one entry (empty list when everything is unique).
  function duplicateIds() {
    var seen = {},
      dups = [];
    data.entries.forEach(function (e) {
      var k = String(e.id || '')
        .trim()
        .toLowerCase();
      if (!k) return;
      if (seen[k] && dups.indexOf(e.id) < 0) dups.push(e.id);
      seen[k] = true;
    });
    return dups;
  }

  function toast(msg, isError) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (isError ? ' error' : '');
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(
      function () {
        t.hidden = true;
      },
      isError ? 6000 : 2500,
    );
  }

  // Resolve a src as the editor server can show it (relative paths live under src/).
  function assetUrl(src) {
    if (!src) return '';
    if (/^(https?:)?\/\//i.test(src) || /^data:/i.test(src)) return src;
    return '/src/' + src.replace(/^\/+/, '');
  }

  function entryDateValue(e) {
    return e.datetime || e.date || '';
  }

  function entryTime(e) {
    var v = entryDateValue(e);
    if (!v) return null;
    var m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
    var t = m
      ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime()
      : Date.parse(v);
    return isNaN(t) ? null : t;
  }

  function formatDate(e) {
    var t = entryTime(e);
    if (t === null) return entryDateValue(e) || 'No date';
    var d = new Date(t);
    var opts = { year: 'numeric', month: 'short', day: 'numeric' };
    if (e.datetime) {
      opts.hour = 'numeric';
      opts.minute = '2-digit';
    }
    return d.toLocaleString(undefined, opts);
  }

  function sortedEntries() {
    return data.entries
      .map(function (e, i) {
        return { e: e, i: i, t: entryTime(e) };
      })
      .sort(function (a, b) {
        if (a.t === null && b.t === null) return a.i - b.i;
        if (a.t === null) return 1;
        if (b.t === null) return -1;
        return a.t - b.t || a.i - b.i;
      })
      .map(function (x) {
        return x.e;
      });
  }

  function entryProblems(e) {
    var p = [];
    if (!stripHtml(e.title)) p.push('missing title');
    if (!entryDateValue(e)) p.push('missing date');
    else if (entryTime(e) === null) p.push('date not recognised');
    if (!stripHtml(e.body) && !(e.body || '').match(/<img|<iframe/i)) p.push('missing text');
    if (!e.id) p.push('missing ID');
    else if (
      data.entries.some(function (o) {
        return o !== e && sameId(o.id, e.id);
      })
    )
      p.push('duplicate ID — every entry needs its own');
    if (
      (e.sources || []).some(function (s) {
        return s.type === 'entry' && !citedEntry(s);
      })
    )
      p.push('cites an entry that no longer exists');
    return p;
  }

  function colorHex(c) {
    if (!c) return NAMED_COLORS.grey;
    return NAMED_COLORS[c] || c;
  }

  function current() {
    return (
      data.entries.filter(function (e) {
        return e._key === selectedKey;
      })[0] || null
    );
  }

  function tagUsage(name) {
    return data.entries.filter(function (e) {
      return (e.categories || []).indexOf(name) >= 0;
    }).length;
  }

  function groupNames() {
    var seen = [];
    data.tags.forEach(function (t) {
      if (t.group && seen.indexOf(t.group) < 0) seen.push(t.group);
    });
    return seen;
  }

  // A readable reason for a failed request. When the browser can't reach the editor at all
  // ("Failed to fetch"), the editor program has stopped, so say how to start it again.
  function problem(err) {
    if (err instanceof TypeError || /failed to fetch|network/i.test(String(err && err.message)))
      return 'the editor is not running. Start it again with "1.Open Editor.bat" (or npm run editor), then try again in this tab: changes you made here are kept until you close or reload it.';
    return (err && err.message) || String(err);
  }

  // ============================================================== load / save
  function load() {
    return Promise.all([
      fetch('/api/data').then(function (r) {
        return r.json();
      }),
      fetch('/api/config').then(function (r) {
        return r.json();
      }),
    ])
      .then(function (res) {
        data = res[0];
        data.settings = data.settings || {};
        data.tags = data.tags || [];
        data.entries = data.entries || [];
        // The server has already repaired duplicate/missing IDs (see scripts/entries.js) and tells
        // us what it changed, so we can show that and save the repaired version.
        var fixes = data._fixes || [];
        delete data._fixes;
        data.entries.forEach(function (e) {
          e._key = ++keySeq;
          e.categories = e.categories || [];
          // Automatic IDs keep following the text; IDs you typed yourself are left alone.
          e._autoId = !e.id || e.id === slugify(e.title) || TimelineIds.isGeneratedId(e, e.id);
        });
        linkCitations();
        // make sure every tag used on an entry is in the registry
        data.entries.forEach(function (e) {
          e.categories.forEach(function (c) {
            if (
              !data.tags.some(function (t) {
                return t.name === c;
              })
            )
              data.tags.push({ name: c, group: '' });
          });
        });
        previewUrl = res[1].previewUrl;
        if (previewUrl) {
          $('#preview-link').href = previewUrl;
          $('#preview-link').hidden = false;
        }
        renderAll();
        setStatus('Loaded');
        if (fixes.length) {
          toast(
            fixes.length === 1 ? fixes[0] : fixes[0] + ' (and ' + (fixes.length - 1) + ' more)',
          );
          fixes.forEach(function (line) {
            console.info('[timeline] ' + line);
          });
          markDirty(); // save the repaired IDs
        }
      })
      .catch(function (err) {
        toast('Could not load timeline data: ' + problem(err), true);
      });
  }

  function serialize() {
    var clean = {
      settings: data.settings,
      tags: data.tags.map(function (t) {
        return t.group ? { name: t.name, group: t.group } : { name: t.name };
      }),
      entries: data.entries.map(function (e) {
        var out = {};
        Object.keys(e).forEach(function (k) {
          if (k.charAt(0) === '_') return;
          var v = e[k];
          if (v === '' || v == null) return;
          if (Array.isArray(v) && !v.length) return;
          out[k] = v;
        });
        if (out.image) {
          var img = {};
          ['src', 'link', 'alt', 'caption'].forEach(function (k) {
            if (e.image[k]) img[k] = e.image[k];
          });
          if (img.src) out.image = img;
          else delete out.image;
        }
        if (out.links) {
          out.links = out.links
            .filter(function (l) {
              return l.href;
            })
            .map(function (l) {
              var o = { href: l.href, linkText: l.linkText || l.href };
              if (l.extraText) o.extraText = l.extraText;
              return o;
            });
          if (!out.links.length) delete out.links;
        }
        if (out.sources) {
          out.sources = out.sources
            .map(function (s) {
              var target = s.type === 'entry' ? citedEntry(s) : null;
              var o = { src: target ? target.id : s.src };
              if (s.title) o.title = s.title;
              if (s.caption) o.caption = s.caption;
              if (s.type && s.type !== 'auto') o.type = s.type;
              return o;
            })
            .filter(function (o) {
              return o.src;
            });
          if (!out.sources.length) delete out.sources;
        }
        return out;
      }),
    };
    return JSON.stringify(clean, null, 2);
  }

  function setStatus(text, cls) {
    var s = $('#save-status');
    s.textContent = text;
    s.className = 'save-status' + (cls ? ' ' + cls : '');
  }

  function markDirty() {
    dirty = true;
    setStatus('Unsaved changes', 'dirty');
    clearTimeout(saveTimer);
    if ($('#autosave').checked) saveTimer = setTimeout(save, 1200);
  }

  function save() {
    clearTimeout(saveTimer);
    if (saving) {
      saveTimer = setTimeout(save, 500);
      return;
    }
    // Primary-key rule: never save while two entries share an ID (the server would refuse it).
    var dups = duplicateIds();
    if (dups.length) {
      setStatus('Not saved: ID "' + dups[0] + '" is used twice', 'error');
      return;
    }
    saving = true;
    setStatus('Saving…');
    var body = serialize();
    fetch('/api/data', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: body,
    })
      .then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j.error || r.status);
          return j;
        });
      })
      .then(function (res) {
        saving = false;
        dirty = false;
        if (res && res.fixes && res.fixes.length) toast(res.fixes[0]);
        setStatus(
          'Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          'ok',
        );
      })
      .catch(function (err) {
        saving = false;
        setStatus('Save failed', 'error');
        toast('Save failed: ' + problem(err), true);
      });
  }

  // ============================================================== uploads
  function upload(file, kind, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload?kind=' + kind + '&name=' + encodeURIComponent(file.name));
      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
      };
      xhr.onload = function () {
        try {
          var j = JSON.parse(xhr.responseText);
          if (xhr.status >= 400) reject(new Error(j.error || xhr.status));
          else resolve(j);
        } catch (e) {
          reject(e);
        }
      };
      xhr.onerror = function () {
        reject(new TypeError('Network error'));
      };
      xhr.send(file);
    });
  }

  function guessType(src) {
    src = (src || '').toLowerCase().split(/[?#]/)[0];
    if (/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/.test(src)) return 'image';
    if (/\.pdf$/.test(src)) return 'pdf';
    if (/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/.test(src)) return 'audio';
    if (/\.(mp4|webm|mov|m4v|ogv)$/.test(src)) return 'video';
    if (/(youtube\.com|youtu\.be|vimeo\.com)\//.test(src)) return 'embed';
    if (/^(https?:)?\/\//.test(src)) return 'link'; // other web pages open in a new tab
    return 'other';
  }

  function fileTitle(name) {
    return name
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
  }

  // Simple "pick a previously uploaded file" dialog. Resolves with a path or null.
  function chooseUploaded(kind) {
    return fetch('/api/uploads?kind=' + kind)
      .then(function (r) {
        return r.json();
      })
      .then(function (j) {
        return new Promise(function (resolve) {
          var modal = $('#files-modal');
          var list = $('#file-list');
          if (!j.files.length) {
            list.innerHTML = '<li class="help">Nothing uploaded yet.</li>';
          } else {
            list.innerHTML = j.files
              .map(function (f) {
                var t = guessType(f);
                var thumb =
                  t === 'image'
                    ? '<img src="' + esc(assetUrl(f)) + '" alt="">'
                    : '<i class="fas ' + TYPE_ICONS[t] + '"></i>';
                return (
                  '<li><button type="button" data-file="' +
                  esc(f) +
                  '">' +
                  thumb +
                  '<span>' +
                  esc(f.split('/').pop()) +
                  '</span></button></li>'
                );
              })
              .join('');
          }
          openModal(modal, function () {
            resolve(null);
          });
          list.onclick = function (e) {
            var b = e.target.closest('[data-file]');
            if (!b) return;
            closeModal(modal, true);
            resolve(b.getAttribute('data-file'));
          };
        });
      });
  }

  // ============================================================== modals
  function openModal(modal, onCancel) {
    modal.hidden = false;
    modal._onCancel = onCancel;
    var focusTarget = $('input', modal) || $('button', modal);
    if (focusTarget)
      setTimeout(function () {
        focusTarget.focus();
      }, 0);
  }

  function closeModal(modal, silent) {
    modal.hidden = true;
    if (!silent && modal._onCancel) modal._onCancel();
    modal._onCancel = null;
  }

  $$('.modal').forEach(function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.closest('[data-close]')) closeModal(m);
    });
  });

  // ============================================================== views
  function showView(name) {
    $$('.tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-view') === name);
    });
    $$('.view').forEach(function (v) {
      v.hidden = v.id !== 'view-' + name;
    });
    if (name === 'tags') renderTagsView();
    if (name === 'settings') renderSettings();
    if (name === 'entries') {
      renderEntryList();
      renderEntryForm();
    }
  }

  $$('.tab').forEach(function (t) {
    t.addEventListener('click', function () {
      showView(t.getAttribute('data-view'));
    });
  });

  function renderAll() {
    renderCounts();
    renderEntryList();
    renderEntryForm();
  }

  function renderCounts() {
    $('#entry-count').textContent = data.entries.length;
    $('#tag-count').textContent = data.tags.length;
  }

  // ============================================================== entry list
  function renderEntryList() {
    var q = ($('#entry-search').value || '').toLowerCase().trim();
    var list = $('#entry-list');
    var items = sortedEntries().filter(function (e) {
      if (!q) return true;
      return (
        (
          stripHtml(e.title) +
          ' ' +
          stripHtml(e.body) +
          ' ' +
          (e.categories || []).join(' ') +
          ' ' +
          entryDateValue(e)
        )
          .toLowerCase()
          .indexOf(q) >= 0
      );
    });
    var lastYear = null;
    list.innerHTML =
      items
        .map(function (e) {
          var t = entryTime(e);
          var year = t === null ? 'No date' : new Date(t).getFullYear();
          var head = '';
          if (year !== lastYear) {
            head = '<li class="year-head">' + year + '</li>';
            lastYear = year;
          }
          var probs = entryProblems(e);
          return (
            head +
            '<li class="entry-item' +
            (e._key === selectedKey ? ' selected' : '') +
            '" data-key="' +
            e._key +
            '">' +
            '<span class="mini-icon" style="background:' +
            esc(colorHex(e.color)) +
            '">' +
            (e.faicon
              ? '<i class="' + esc(e.faprefix || 'fas') + ' fa-' + esc(e.faicon) + '"></i>'
              : '') +
            '</span>' +
            '<span class="entry-item-text"><span class="entry-item-date">' +
            esc(formatDate(e)) +
            '</span>' +
            '<span class="entry-item-title">' +
            esc(stripHtml(e.title) || 'Untitled entry') +
            '</span>' +
            ((e.categories || []).length || (e.sources || []).length
              ? '<span class="entry-item-meta">' +
                ((e.categories || []).length
                  ? '<i class="fas fa-tag"></i> ' + e.categories.length + ' '
                  : '') +
                ((e.sources || []).length
                  ? '<i class="fas fa-paperclip"></i> ' + e.sources.length
                  : '') +
                '</span>'
              : '') +
            '</span>' +
            (probs.length
              ? '<i class="fas fa-triangle-exclamation warn" title="' +
                esc(probs.join(', ')) +
                '"></i>'
              : '') +
            '</li>'
          );
        })
        .join('') ||
      '<li class="help pad">No entries' + (q ? ' match “' + esc(q) + '”' : ' yet') + '.</li>';
    renderCounts();
  }

  $('#entry-list').addEventListener('click', function (e) {
    var li = e.target.closest('.entry-item');
    if (!li) return;
    selectedKey = +li.getAttribute('data-key');
    renderEntryList();
    renderEntryForm();
  });
  $('#entry-search').addEventListener('input', renderEntryList);

  function todayString() {
    var d = new Date();
    var p = function (n) {
      return (n < 10 ? '0' : '') + n;
    };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  $('#new-entry').addEventListener('click', function () {
    var e = {
      _key: ++keySeq,
      _autoId: true,
      id: '', // filled in below from key words, and updated as you type
      title: '',
      date: todayString(),
      categories: [],
      color: 'grey',
      faicon: '',
      faprefix: 'fas',
      body: '',
      links: [],
      sources: [],
    };
    e.id = autoId(e);
    data.entries.push(e);
    selectedKey = e._key;
    showView('entries');
    markDirty();
    setTimeout(function () {
      var t = $('#f-title');
      if (t) t.focus();
    }, 0);
  });

  // ============================================================== entry form
  function renderEntryForm() {
    var e = current();
    var form = $('#entry-form');
    $('#empty-state').hidden = !!e;
    form.hidden = !e;
    if (!e) {
      form.innerHTML = '';
      return;
    }

    var dateVal = entryDateValue(e);
    var dm = dateVal.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/);
    var datePart = dm ? dm[1] : '';
    var timePart = dm && dm[2] ? (dm[2].length === 4 ? '0' + dm[2] : dm[2]) : '';
    var customDate = dateVal && !dm;

    form.innerHTML =
      '<div class="form-head">' +
      '<div class="preview-dot" id="f-dot"></div>' +
      '<div class="form-head-text"><span class="help" id="f-head-date"></span><h2 id="f-head-title"></h2></div>' +
      '<div class="form-head-actions">' +
      (previewUrl
        ? '<a class="btn small" target="_blank" id="f-view" title="View this entry on the preview site"><i class="fas fa-eye"></i> View</a>'
        : '') +
      '<button type="button" class="btn small" id="f-dup"><i class="fas fa-copy"></i> Duplicate</button>' +
      '<button type="button" class="btn small danger" id="f-del"><i class="fas fa-trash"></i> Delete</button>' +
      '</div>' +
      '</div>' +
      '<div class="problems" id="f-problems"></div>' +
      '<fieldset><legend>Basics</legend>' +
      '<label class="field"><span>Title <em>(HTML allowed)</em></span><input type="text" id="f-title" value="' +
      esc(e.title) +
      '" placeholder="What happened?"></label>' +
      '<div class="row">' +
      '<label class="field"><span>Date</span><input type="date" id="f-date" value="' +
      esc(datePart) +
      '"></label>' +
      '<label class="field"><span>Time <em>(optional)</em></span><span class="inline"><input type="time" id="f-time" value="' +
      esc(timePart) +
      '"><button type="button" class="icon-btn" id="f-time-clear" title="Remove time"><i class="fas fa-xmark"></i></button></span></label>' +
      '<label class="field grow"><span>ID <em>(link name; made from key words until you change it)</em></span><span class="inline"><input type="text" id="f-id" value="' +
      esc(e.id) +
      '"><button type="button" class="icon-btn" id="f-id-auto" title="Make it from key words again"><i class="fas fa-rotate"></i></button></span></label>' +
      '</div>' +
      (customDate
        ? '<label class="field"><span>Date as written <em>(not a standard date — pick one above to replace it)</em></span><input type="text" id="f-rawdate" value="' +
          esc(dateVal) +
          '"></label>'
        : '') +
      '</fieldset>' +
      '<fieldset><legend>Tags</legend><div id="f-tags"></div></fieldset>' +
      '<fieldset><legend>Timeline marker</legend>' +
      '<div class="marker-row">' +
      '<div><span class="label">Icon</span>' +
      '<button type="button" class="icon-choice" id="f-icon"></button>' +
      '</div>' +
      '<div class="grow"><span class="label">Color</span><div id="f-colors"></div></div>' +
      '</div>' +
      '</fieldset>' +
      '<fieldset><legend>Text</legend>' +
      '<div class="toolbar" id="f-body-tools">' +
      '<button type="button" data-wrap="strong" title="Bold"><i class="fas fa-bold"></i></button>' +
      '<button type="button" data-wrap="em" title="Italic"><i class="fas fa-italic"></i></button>' +
      '<button type="button" data-cmd="link" title="Link"><i class="fas fa-link"></i></button>' +
      '<button type="button" data-cmd="ul" title="Bulleted list (one item per line)"><i class="fas fa-list-ul"></i></button>' +
      '<button type="button" data-cmd="paras" title="Turn blank-line-separated text into paragraphs"><i class="fas fa-paragraph"></i> Paragraphs</button>' +
      '</div>' +
      '<textarea id="f-body" rows="8" placeholder="Describe the event. HTML is allowed.">' +
      esc(e.body) +
      '</textarea>' +
      '<div class="body-preview" id="f-body-preview"></div>' +
      '</fieldset>' +
      '<fieldset><legend>Source documents <em>(open in a zoomable viewer on the site)</em></legend><div id="f-sources"></div></fieldset>' +
      '<fieldset><legend>Image <em>(shown inside the entry)</em></legend><div id="f-image"></div></fieldset>' +
      '<fieldset><legend>Links</legend><div id="f-links"></div></fieldset>';

    // --- basics
    $('#f-title').addEventListener('input', function () {
      e.title = this.value;
      refreshAutoId(e); // only matters while the entry has no text yet
      changed();
    });
    $('#f-id').addEventListener('input', function () {
      e.id = this.value.trim().replace(/\s+/g, '-');
      e._autoId = false;
      changed();
    });
    // When you leave the ID box: an empty ID is made from key words again, and an ID another
    // entry already uses gets the next number in its series (cat -> cat-2).
    $('#f-id').addEventListener('change', function () {
      var wanted = e.id;
      if (!wanted) {
        e._autoId = true;
        e.id = autoId(e);
      } else {
        var owner = idOwner(wanted, e._key);
        if (owner) {
          e.id = uniqueId(wanted, e._key);
          toast(
            'The ID "' +
              wanted +
              '" is already used by "' +
              (stripHtml(owner.title) || 'another entry') +
              '", so this one is now "' +
              e.id +
              '".',
          );
        }
      }
      this.value = e.id;
      changed();
    });
    $('#f-id-auto').addEventListener('click', function () {
      e._autoId = true;
      e.id = autoId(e);
      $('#f-id').value = e.id;
      changed();
    });
    var setDate = function () {
      var d = $('#f-date').value,
        t = $('#f-time').value;
      delete e.date;
      delete e.datetime;
      if (d && t) e.datetime = d + ' ' + t;
      else if (d) e.date = d;
      changed();
    };
    $('#f-date').addEventListener('change', setDate);
    $('#f-time').addEventListener('change', setDate);
    $('#f-time-clear').addEventListener('click', function () {
      $('#f-time').value = '';
      setDate();
    });
    if ($('#f-rawdate')) {
      $('#f-rawdate').addEventListener('input', function () {
        delete e.datetime;
        e.date = this.value;
        changed();
      });
    }

    // --- body
    var body = $('#f-body');
    body.addEventListener('input', function () {
      e.body = body.value;
      refreshAutoId(e);
      changed();
    });
    $('#f-body-tools').addEventListener('click', function (ev) {
      var b = ev.target.closest('button');
      if (!b) return;
      var s = body.selectionStart,
        en = body.selectionEnd,
        sel = body.value.slice(s, en),
        rep;
      if (b.getAttribute('data-wrap')) {
        var tag = b.getAttribute('data-wrap');
        rep = '<' + tag + '>' + (sel || 'text') + '</' + tag + '>';
      } else if (b.getAttribute('data-cmd') === 'link') {
        var href = prompt('Link address (URL):', 'https://');
        if (!href) return;
        rep =
          '<a href="' +
          href.replace(/"/g, '&quot;') +
          '" target="_blank">' +
          (sel || href) +
          '</a>';
      } else if (b.getAttribute('data-cmd') === 'ul') {
        var lines = (sel || 'Item').split(/\n/).filter(function (l) {
          return l.trim();
        });
        rep =
          '<ul>\n' +
          lines
            .map(function (l) {
              return '  <li>' + l.trim() + '</li>';
            })
            .join('\n') +
          '\n</ul>';
      } else if (b.getAttribute('data-cmd') === 'paras') {
        var target = sel || body.value;
        var paras = stripTags(target)
          .split(/\n\s*\n/)
          .map(function (p) {
            return p.trim();
          })
          .filter(Boolean);
        rep = paras
          .map(function (p) {
            return '<p>' + p.replace(/\n/g, '<br>') + '</p>';
          })
          .join('\n');
        if (!sel) {
          s = 0;
          en = body.value.length;
        }
      }
      body.focus();
      body.setRangeText(rep, s, en, 'select');
      e.body = body.value;
      refreshAutoId(e);
      changed();
    });
    function stripTags(t) {
      return t.replace(/<\/?p>/g, '\n\n');
    }

    // --- view / duplicate / delete
    if ($('#f-view')) $('#f-view').href = previewUrl + '#' + encodeURIComponent(e.id);
    $('#f-dup').addEventListener('click', function () {
      var copy = JSON.parse(
        JSON.stringify(e, function (k, v) {
          return k.charAt(0) === '_' ? undefined : v;
        }),
      );
      copy._key = ++keySeq;
      (copy.sources || []).forEach(function (src, i) {
        if (src.type === 'entry') src._ref = e.sources[i]._ref;
      });
      copy._autoId = true;
      copy.title = (copy.title || '') + ' (copy)';
      copy.id = autoId(copy); // same key words, next number: justin-cake-1 -> justin-cake-2
      data.entries.push(copy);
      selectedKey = copy._key;
      renderAll();
      markDirty();
      toast('Entry duplicated');
    });
    $('#f-del').addEventListener('click', function () {
      var citers = citingEntries(e);
      if (
        !confirm(
          'Delete “' +
            (stripHtml(e.title) || 'Untitled entry') +
            '”? This cannot be undone once saved.' +
            (citers.length
              ? '\n\n' +
                citers.length +
                (citers.length === 1 ? ' other entry cites' : ' other entries cite') +
                ' this one; those citations will be removed too.'
              : ''),
        )
      )
        return;
      citers.forEach(function (x) {
        x.sources = x.sources.filter(function (src) {
          return !(src.type === 'entry' && citedEntry(src) === e);
        });
      });
      data.entries = data.entries.filter(function (x) {
        return x !== e;
      });
      selectedKey = null;
      renderAll();
      markDirty();
    });

    renderHead();
    renderTagPicker();
    renderMarker();
    renderSources();
    renderImage();
    renderLinks();
    updateBodyPreview();
  }

  // Called after any edit to the current entry: refresh lightweight bits, not the whole form.
  function changed() {
    renderHead();
    updateBodyPreview();
    renderEntryList();
    markDirty();
  }

  function renderHead() {
    var e = current();
    if (!e) return;
    $('#f-head-title').textContent = stripHtml(e.title) || 'Untitled entry';
    $('#f-head-date').textContent = formatDate(e);
    var dot = $('#f-dot');
    dot.style.background = colorHex(e.color);
    dot.innerHTML = e.faicon
      ? '<i class="' + esc(e.faprefix || 'fas') + ' fa-' + esc(e.faicon) + '"></i>'
      : '';
    var probs = entryProblems(e);
    $('#f-problems').innerHTML = probs.length
      ? '<i class="fas fa-triangle-exclamation"></i> Needs attention: ' + esc(probs.join(', '))
      : '';
    if ($('#f-view')) $('#f-view').href = previewUrl + '#' + encodeURIComponent(e.id);
  }

  function updateBodyPreview() {
    var e = current();
    var p = $('#f-body-preview');
    if (!e || !p) return;
    p.innerHTML = e.body
      ? /^\s*<p>/.test(e.body)
        ? e.body
        : '<p>' + e.body + '</p>'
      : '<p class="help">Preview appears here.</p>';
  }

  // ============================================================== tags on an entry
  function renderTagPicker() {
    var e = current();
    var box = $('#f-tags');
    if (!e || !box) return;
    var filterVal = box._filter || '';
    var selected = e.categories;

    var groups = {};
    var order = [];
    data.tags.forEach(function (t) {
      var g = t.group || '';
      if (!groups[g]) {
        groups[g] = [];
        order.push(g);
      }
      groups[g].push(t.name);
    });
    order.sort(function (a, b) {
      return (a === '') - (b === '');
    });

    var f = filterVal.toLowerCase();
    var groupHtml = order
      .map(function (g) {
        var names = groups[g].filter(function (n) {
          return !f || n.toLowerCase().indexOf(f) >= 0 || g.toLowerCase().indexOf(f) >= 0;
        });
        if (!names.length) return '';
        return (
          '<div class="tp-group"><span class="tp-group-name">' +
          esc(g || (order.length > 1 ? 'Other' : 'All tags')) +
          '</span>' +
          names
            .map(function (n) {
              var on = selected.indexOf(n) >= 0;
              return (
                '<button type="button" class="chip' +
                (on ? ' on' : '') +
                '" data-tag="' +
                esc(n) +
                '" aria-pressed="' +
                on +
                '">' +
                (on ? '<i class="fas fa-check"></i> ' : '') +
                esc(n) +
                '</button>'
              );
            })
            .join('') +
          '</div>'
        );
      })
      .join('');

    box.innerHTML =
      '<div class="tp-selected">' +
      (selected.length
        ? selected
            .map(function (n) {
              return (
                '<span class="chip on removable" data-remove="' +
                esc(n) +
                '" title="Remove tag">' +
                esc(n) +
                ' <i class="fas fa-xmark"></i></span>'
              );
            })
            .join('')
        : '<span class="help">No tags yet — click tags below to add them.</span>') +
      '</div>' +
      '<div class="tp-tools">' +
      '<input type="search" class="tp-filter" placeholder="Find a tag…" value="' +
      esc(filterVal) +
      '">' +
      '<span class="tp-new"><input type="text" class="tp-new-name" placeholder="New tag"><input type="text" class="tp-new-group" placeholder="Group (optional)" list="group-options"><button type="button" class="btn small tp-create"><i class="fas fa-plus"></i> Create &amp; add</button></span>' +
      '</div>' +
      '<div class="tp-all">' +
      (groupHtml ||
        '<span class="help">No tags' +
          (f ? ' match' : ' exist yet — create one above') +
          '.</span>') +
      '</div>';

    refreshGroupDatalist();

    $('.tp-filter', box).addEventListener('input', function () {
      box._filter = this.value;
      var pos = this.selectionStart;
      renderTagPicker();
      var nf = $('.tp-filter', box);
      nf.focus();
      nf.setSelectionRange(pos, pos);
    });
    box.onclick = function (ev) {
      var chip = ev.target.closest('[data-tag]');
      var rm = ev.target.closest('[data-remove]');
      if (chip) {
        var n = chip.getAttribute('data-tag');
        var i = e.categories.indexOf(n);
        if (i >= 0) e.categories.splice(i, 1);
        else e.categories.push(n);
      } else if (rm) {
        e.categories = e.categories.filter(function (x) {
          return x !== rm.getAttribute('data-remove');
        });
      } else if (ev.target.closest('.tp-create')) {
        createTagFromPicker();
        return;
      } else return;
      renderTagPicker();
      changed();
    };
    $('.tp-new-name', box).addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        createTagFromPicker();
      }
    });

    function createTagFromPicker() {
      var name = $('.tp-new-name', box).value.trim();
      var group = $('.tp-new-group', box).value.trim();
      var err = addTag(name, group);
      if (err) {
        toast(err, true);
        return;
      }
      if (e.categories.indexOf(name) < 0) e.categories.push(name);
      box._filter = '';
      renderTagPicker();
      changed();
    }
  }

  function addTag(name, group) {
    if (!name) return 'Type a tag name first.';
    if (name.indexOf(',') >= 0) return 'Tags cannot contain commas.';
    if (
      !data.tags.some(function (t) {
        return t.name === name;
      })
    ) {
      data.tags.push({ name: name, group: group || '' });
      renderCounts();
    }
    return null;
  }

  function refreshGroupDatalist() {
    $('#group-options').innerHTML = groupNames()
      .map(function (g) {
        return '<option value="' + esc(g) + '">';
      })
      .join('');
  }

  // ============================================================== marker (icon + color)
  function renderMarker() {
    var e = current();
    if (!e) return;
    var iconBtn = $('#f-icon');
    iconBtn.innerHTML = e.faicon
      ? '<i class="' +
        esc(e.faprefix || 'fas') +
        ' fa-' +
        esc(e.faicon) +
        '"></i><span>' +
        esc(e.faicon) +
        '</span>'
      : '<i class="fas fa-plus"></i><span>Choose…</span>';
    iconBtn.onclick = function () {
      openIconPicker(function (choice) {
        e.faicon = choice ? choice.name : '';
        e.faprefix = choice ? choice.prefix : 'fas';
        renderMarker();
        changed();
      });
    };

    var used = [];
    data.entries.forEach(function (x) {
      var h = colorHex(x.color).toLowerCase();
      if (x.color && /^#/.test(x.color) && used.indexOf(h) < 0 && PALETTE.indexOf(h) < 0)
        used.push(h);
    });
    var hex = colorHex(e.color);
    var sw = function (value, label) {
      var on =
        (e.color || 'grey') === value ||
        colorHex(e.color).toLowerCase() === colorHex(value).toLowerCase();
      return (
        '<button type="button" class="swatch' +
        (on ? ' on' : '') +
        '" data-color="' +
        esc(value) +
        '" style="background:' +
        esc(colorHex(value)) +
        '" title="' +
        esc(label || value) +
        '"></button>'
      );
    };
    $('#f-colors').innerHTML =
      '<div class="swatches">' +
      sw('green', 'green') +
      sw('red', 'red') +
      sw('grey', 'grey') +
      PALETTE.slice(3)
        .map(function (c) {
          return sw(c);
        })
        .join('') +
      (used.length
        ? '<span class="sw-sep" title="Colors used on other entries"></span>' +
          used
            .map(function (c) {
              return sw(c, c + ' (used elsewhere)');
            })
            .join('')
        : '') +
      '</div>' +
      '<div class="color-custom">' +
      '<label class="color-wheel" title="Pick any color"><input type="color" id="f-color-picker" value="' +
      esc(/^#[0-9a-f]{6}$/i.test(hex) ? hex : expandHex(hex)) +
      '"><i class="fas fa-eye-dropper"></i> Custom</label>' +
      '<input type="text" id="f-color-hex" value="' +
      esc(hex) +
      '" maxlength="7" spellcheck="false">' +
      '</div>';

    $('#f-colors').onclick = function (ev) {
      var b = ev.target.closest('[data-color]');
      if (!b) return;
      e.color = b.getAttribute('data-color');
      renderMarker();
      changed();
    };
    $('#f-color-picker').addEventListener('input', function () {
      e.color = this.value;
      $('#f-color-hex').value = this.value;
      renderHead();
      markDirty();
    });
    $('#f-color-picker').addEventListener('change', function () {
      renderMarker();
      changed();
    });
    $('#f-color-hex').addEventListener('change', function () {
      var v = this.value.trim();
      if (v && v.charAt(0) !== '#') v = '#' + v;
      if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) {
        toast('Use a hex color like #3366ff', true);
        this.value = colorHex(e.color);
        return;
      }
      e.color = v.toLowerCase();
      renderMarker();
      changed();
    });
  }

  function expandHex(h) {
    var m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(h || '');
    return m ? '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3] : '#999999';
  }

  // ============================================================== icon picker
  var iconPick = { cb: null, cat: 'all', style: 'all' };

  function loadIcons() {
    if (iconData) return Promise.resolve(iconData);
    return fetch('/api/icons')
      .then(function (r) {
        return r.json();
      })
      .then(function (j) {
        iconData = j;
        iconData.byName = {};
        j.icons.forEach(function (i) {
          iconData.byName[i.n] = i;
        });
        return j;
      });
  }

  function openIconPicker(cb) {
    iconPick.cb = cb;
    var modal = $('#icon-modal');
    openModal(modal, null);
    $('#icon-grid').innerHTML = '<p class="help">Loading icons…</p>';
    loadIcons()
      .then(function () {
        var cats =
          '<li><button type="button" data-cat="all" class="' +
          (iconPick.cat === 'all' ? 'active' : '') +
          '">All icons</button></li>' +
          iconData.categories
            .map(function (c) {
              return (
                '<li><button type="button" data-cat="' +
                esc(c.id) +
                '" class="' +
                (iconPick.cat === c.id ? 'active' : '') +
                '">' +
                esc(c.label) +
                ' <span>' +
                c.icons.length +
                '</span></button></li>'
              );
            })
            .join('');
        $('#icon-cats').innerHTML = cats;
        renderIconGrid();
      })
      .catch(function (err) {
        $('#icon-grid').innerHTML =
          '<p class="help">Could not load icons: ' + esc(problem(err)) + '</p>';
      });
  }

  function prefixFor(icon, style) {
    if (style === 'brands' || (icon.s.indexOf('solid') < 0 && icon.s.indexOf('regular') < 0))
      return 'fab';
    if (style === 'regular' && icon.s.indexOf('regular') >= 0) return 'far';
    if (icon.s.indexOf('solid') >= 0) return 'fas';
    return icon.s.indexOf('regular') >= 0 ? 'far' : 'fab';
  }

  function renderIconGrid() {
    var q = $('#icon-search').value.toLowerCase().trim();
    var style = iconPick.style;
    var list = iconData.icons;
    if (iconPick.cat !== 'all' && !q) {
      var cat = iconData.categories.filter(function (c) {
        return c.id === iconPick.cat;
      })[0];
      list = cat
        ? cat.icons
            .map(function (n) {
              return iconData.byName[n];
            })
            .filter(Boolean)
        : [];
    }
    if (style !== 'all')
      list = list.filter(function (i) {
        return i.s.indexOf(style) >= 0;
      });
    if (!q && iconPick.cat === 'all') {
      // Browsing everything: everyday icons first, brand logos and single letters/digits last.
      var rank = function (i) {
        return (
          (i.s.indexOf('brands') >= 0 && i.s.length === 1 ? 2 : 0) + (i.n.length === 1 ? 1 : 0)
        );
      };
      list = list.slice().sort(function (a, b) {
        return rank(a) - rank(b) || a.n.localeCompare(b.n);
      });
    }
    if (q) {
      var words = q.split(/\s+/);
      list = list
        .map(function (i) {
          var hay = i.n + ' ' + i.l.toLowerCase() + ' ' + i.t.toLowerCase();
          var score = 0;
          for (var w = 0; w < words.length; w++) {
            var word = words[w];
            if (hay.indexOf(word) < 0) return null;
            if (i.n === word) score += 100;
            else if (i.n.indexOf(word) === 0) score += 40;
            else if (i.n.indexOf(word) >= 0) score += 20;
            else score += 5; // matched a search term / synonym
          }
          return { i: i, score: score };
        })
        .filter(Boolean)
        .sort(function (a, b) {
          return b.score - a.score || a.i.n.length - b.i.n.length;
        })
        .map(function (x) {
          return x.i;
        });
    }
    var LIMIT = 400;
    $('#icon-grid').innerHTML =
      list
        .slice(0, LIMIT)
        .map(function (i) {
          var px = prefixFor(i, style);
          return (
            '<button type="button" class="icon-cell" data-icon="' +
            esc(i.n) +
            '" data-prefix="' +
            px +
            '" title="' +
            esc(i.l) +
            '"><i class="' +
            px +
            ' fa-' +
            esc(i.n) +
            '"></i><span>' +
            esc(i.n) +
            '</span></button>'
          );
        })
        .join('') || '<p class="help">No icons found. Try a different word.</p>';
    $('#icon-more').textContent =
      list.length > LIMIT
        ? 'Showing ' + LIMIT + ' of ' + list.length + ' — type to narrow it down.'
        : list.length + ' icons';

    // Icons already used elsewhere in the timeline, for quick re-use
    var used = [];
    data.entries.forEach(function (e) {
      if (
        e.faicon &&
        !used.some(function (u) {
          return u.n === e.faicon && u.p === (e.faprefix || 'fas');
        })
      )
        used.push({ n: e.faicon, p: e.faprefix || 'fas' });
    });
    $('#icon-recent').innerHTML =
      used.length && !q
        ? '<span class="label">Used in this timeline</span><div class="icon-grid compact">' +
          used
            .map(function (u) {
              return (
                '<button type="button" class="icon-cell" data-icon="' +
                esc(u.n) +
                '" data-prefix="' +
                esc(u.p) +
                '" title="' +
                esc(u.n) +
                '"><i class="' +
                esc(u.p) +
                ' fa-' +
                esc(u.n) +
                '"></i></button>'
              );
            })
            .join('') +
          '</div>'
        : '';
  }

  $('#icon-search').addEventListener('input', function () {
    if (iconData) renderIconGrid();
  });
  $('#icon-cats').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]');
    if (!b) return;
    iconPick.cat = b.getAttribute('data-cat');
    $('#icon-search').value = '';
    $$('#icon-cats button').forEach(function (x) {
      x.classList.toggle('active', x === b);
    });
    renderIconGrid();
  });
  $('#icon-style').addEventListener('click', function (e) {
    var b = e.target.closest('[data-style]');
    if (!b) return;
    iconPick.style = b.getAttribute('data-style');
    $$('#icon-style button').forEach(function (x) {
      x.classList.toggle('active', x === b);
    });
    renderIconGrid();
  });
  $('#icon-modal').addEventListener('click', function (e) {
    var cell = e.target.closest('.icon-cell');
    if (!cell) return;
    closeModal($('#icon-modal'), true);
    if (iconPick.cb)
      iconPick.cb({
        name: cell.getAttribute('data-icon'),
        prefix: cell.getAttribute('data-prefix'),
      });
  });
  $('#icon-none').addEventListener('click', function () {
    closeModal($('#icon-modal'), true);
    if (iconPick.cb) iconPick.cb(null);
  });

  // ============================================================== sources
  // A source that cites another entry. On the site it opens a preview of that entry in the popup.
  function citationRow(s, i, count) {
    var t = citedEntry(s);
    return (
      '<li class="source-row citation-row" data-i="' +
      i +
      '">' +
      '<div class="source-thumb"><i class="fas fa-timeline"></i></div>' +
      '<div class="source-fields">' +
      (t
        ? '<div class="cites">Previews the entry <strong>' +
          esc(stripHtml(t.title) || 'Untitled entry') +
          '</strong> <span class="muted">' +
          esc(formatDate(t)) +
          '</span></div>'
        : '<div class="cites missing"><i class="fas fa-triangle-exclamation"></i> The cited entry no longer exists — choose another or remove this.</div>') +
      '<input type="text" data-k="title" value="' +
      esc(s.title) +
      '" placeholder="Title shown to readers (default: that entry\'s title)">' +
      '<input type="text" data-k="caption" value="' +
      esc(s.caption) +
      '" placeholder="Caption / description (optional)">' +
      '</div>' +
      '<div class="row-actions">' +
      (t
        ? '<button type="button" class="icon-btn" data-act="goto" title="Edit that entry"><i class="fas fa-pen-to-square"></i></button>'
        : '') +
      '<button type="button" class="icon-btn" data-act="change" title="Cite a different entry"><i class="fas fa-right-left"></i></button>' +
      '<button type="button" class="icon-btn" data-act="up" title="Move up"' +
      (i === 0 ? ' disabled' : '') +
      '><i class="fas fa-arrow-up"></i></button>' +
      '<button type="button" class="icon-btn" data-act="down" title="Move down"' +
      (i === count - 1 ? ' disabled' : '') +
      '><i class="fas fa-arrow-down"></i></button>' +
      '<button type="button" class="icon-btn danger" data-act="remove" title="Remove"><i class="fas fa-trash"></i></button>' +
      '</div>' +
      '</li>'
    );
  }

  // Pick an entry (other than `self`) from a searchable list. Resolves to the entry, or null.
  function chooseEntry(self) {
    return new Promise(function (resolve) {
      var modal = $('#entries-modal');
      var list = $('#entry-pick-list');
      var search = $('#entry-pick-q');
      var candidates = sortedEntries().filter(function (x) {
        return x !== self;
      });
      var draw = function () {
        var q = search.value.trim().toLowerCase();
        var shown = candidates.filter(function (x) {
          return (
            !q ||
            (stripHtml(x.title) + ' ' + stripHtml(x.body) + ' ' + (x.categories || []).join(' '))
              .toLowerCase()
              .indexOf(q) >= 0
          );
        });
        list.innerHTML =
          shown
            .map(function (x) {
              return (
                '<li><button type="button" data-key="' +
                x._key +
                '">' +
                '<span class="mini-icon" style="background:' +
                esc(colorHex(x.color)) +
                '">' +
                (x.faicon
                  ? '<i class="' + esc(x.faprefix || 'fas') + ' fa-' + esc(x.faicon) + '"></i>'
                  : '') +
                '</span>' +
                '<span class="entry-item-text"><span class="entry-item-date">' +
                esc(formatDate(x)) +
                '</span><span class="entry-item-title">' +
                esc(stripHtml(x.title) || 'Untitled entry') +
                '</span></span></button></li>'
              );
            })
            .join('') ||
          '<li class="help pad">' +
            (candidates.length ? 'No entries match.' : 'There are no other entries yet.') +
            '</li>';
      };
      search.value = '';
      search.oninput = draw;
      draw();
      openModal(modal, function () {
        resolve(null);
      });
      list.onclick = function (ev) {
        var b = ev.target.closest('[data-key]');
        if (!b) return;
        closeModal(modal, true);
        resolve(byKey(+b.getAttribute('data-key')));
      };
    });
  }

  function renderSources() {
    var e = current();
    var box = $('#f-sources');
    if (!e || !box) return;
    e.sources = e.sources || [];

    box.innerHTML =
      '<ul class="source-list">' +
      e.sources
        .map(function (s, i) {
          if (s.type === 'entry') return citationRow(s, i, e.sources.length);
          var t = s.type && s.type !== 'auto' ? s.type : guessType(s.src);
          var thumb =
            t === 'image' && s.src
              ? '<img src="' + esc(assetUrl(s.src)) + '" alt="">'
              : '<i class="fas ' + TYPE_ICONS[t] + '"></i>';
          return (
            '<li class="source-row" data-i="' +
            i +
            '">' +
            '<div class="source-thumb">' +
            thumb +
            '</div>' +
            '<div class="source-fields">' +
            '<input type="text" data-k="title" value="' +
            esc(s.title) +
            '" placeholder="Title shown to readers">' +
            '<input type="text" data-k="caption" value="' +
            esc(s.caption) +
            '" placeholder="Caption / description (optional)">' +
            '<div class="inline">' +
            '<input type="text" data-k="src" value="' +
            esc(s.src) +
            '" placeholder="File path or URL" class="grow">' +
            '<select data-k="type">' +
            SOURCE_TYPES.map(function (o) {
              return (
                '<option value="' +
                o[0] +
                '"' +
                ((s.type || 'auto') === o[0] ? ' selected' : '') +
                '>' +
                o[1] +
                (o[0] === 'auto' && s.src ? ' (' + guessType(s.src) + ')' : '') +
                '</option>'
              );
            }).join('') +
            '</select>' +
            '</div>' +
            '</div>' +
            '<div class="row-actions">' +
            (s.src
              ? '<a class="icon-btn" href="' +
                esc(assetUrl(s.src)) +
                '" target="_blank" title="Open"><i class="fas fa-arrow-up-right-from-square"></i></a>'
              : '') +
            '<button type="button" class="icon-btn" data-act="replace" title="Replace file"><i class="fas fa-file-arrow-up"></i></button>' +
            '<button type="button" class="icon-btn" data-act="up" title="Move up"' +
            (i === 0 ? ' disabled' : '') +
            '><i class="fas fa-arrow-up"></i></button>' +
            '<button type="button" class="icon-btn" data-act="down" title="Move down"' +
            (i === e.sources.length - 1 ? ' disabled' : '') +
            '><i class="fas fa-arrow-down"></i></button>' +
            '<button type="button" class="icon-btn danger" data-act="remove" title="Remove"><i class="fas fa-trash"></i></button>' +
            '</div>' +
            '</li>'
          );
        })
        .join('') +
      '</ul>' +
      '<div class="dropzone" id="f-drop">' +
      '<i class="fas fa-cloud-arrow-up"></i>' +
      '<span>Drop PDFs, images, audio or video here, or</span>' +
      '<button type="button" class="btn small" id="f-src-upload"><i class="fas fa-upload"></i> Upload files</button>' +
      '<button type="button" class="btn small" id="f-src-existing"><i class="fas fa-folder-open"></i> Already uploaded</button>' +
      '<button type="button" class="btn small" id="f-src-url"><i class="fas fa-globe"></i> Add a web link</button>' +
      '<button type="button" class="btn small" id="f-src-entry"><i class="fas fa-timeline"></i> Cite another entry</button>' +
      '<div class="progress" id="f-src-progress" hidden><div></div></div>' +
      '</div>' +
      '<input type="file" id="f-src-file" multiple hidden accept="image/*,application/pdf,audio/*,video/*,.pdf">';

    var list = $('.source-list', box);
    list.addEventListener('input', function (ev) {
      var row = ev.target.closest('[data-i]');
      var k = ev.target.getAttribute('data-k');
      if (!row || !k) return;
      e.sources[+row.getAttribute('data-i')][k] = ev.target.value;
      markDirty();
      renderEntryList();
    });
    list.addEventListener('change', function (ev) {
      if (ev.target.getAttribute('data-k') === 'src' || ev.target.getAttribute('data-k') === 'type')
        renderSources();
    });
    list.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var i = +b.closest('[data-i]').getAttribute('data-i');
      var act = b.getAttribute('data-act');
      var src = e.sources[i];
      if (act === 'remove') {
        if (
          !confirm(
            src.type === 'entry'
              ? 'Remove this citation from the entry? (The cited entry itself is not changed.)'
              : 'Remove this source document from the entry? (The file itself stays in src/sources.)',
          )
        )
          return;
        e.sources.splice(i, 1);
      } else if (act === 'change') {
        chooseEntry(e).then(function (t) {
          if (!t) return;
          src.src = t.id;
          src._ref = t._key;
          renderSources();
          changed();
        });
        return;
      } else if (act === 'goto') {
        var target = citedEntry(src);
        if (!target) return;
        selectedKey = target._key;
        renderEntryList();
        renderEntryForm();
        return;
      } else if (act === 'up' && i > 0) {
        e.sources.splice(i - 1, 0, e.sources.splice(i, 1)[0]);
      } else if (act === 'down' && i < e.sources.length - 1) {
        e.sources.splice(i + 1, 0, e.sources.splice(i, 1)[0]);
      } else if (act === 'replace') {
        pickFiles(false, function (files) {
          uploadSources(files, function (res) {
            e.sources[i].src = res.path;
            e.sources[i].type = 'auto';
          });
        });
        return;
      }
      renderSources();
      changed();
    });

    var drop = $('#f-drop');
    ['dragenter', 'dragover'].forEach(function (t) {
      drop.addEventListener(t, function (ev) {
        ev.preventDefault();
        drop.classList.add('over');
      });
    });
    ['dragleave', 'drop'].forEach(function (t) {
      drop.addEventListener(t, function () {
        drop.classList.remove('over');
      });
    });
    drop.addEventListener('drop', function (ev) {
      ev.preventDefault();
      if (ev.dataTransfer.files.length) addSourceFiles(ev.dataTransfer.files);
    });
    $('#f-src-upload').addEventListener('click', function () {
      pickFiles(true, addSourceFiles);
    });
    $('#f-src-existing').addEventListener('click', function () {
      chooseUploaded('sources').then(function (p) {
        if (!p) return;
        e.sources.push({ src: p, title: fileTitle(p.split('/').pop()), caption: '', type: 'auto' });
        renderSources();
        changed();
      });
    });
    $('#f-src-entry').addEventListener('click', function () {
      chooseEntry(e).then(function (t) {
        if (!t) return;
        e.sources.push({ type: 'entry', src: t.id, title: '', caption: '', _ref: t._key });
        renderSources();
        changed();
      });
    });
    $('#f-src-url').addEventListener('click', function () {
      var url = prompt(
        'Web address to cite (a lecture, article, archive page…), or a direct link to a PDF, image, audio, video or YouTube/Vimeo page:',
        'https://',
      );
      if (!url || url === 'https://') return;
      e.sources.push({ src: url.trim(), title: '', caption: '', type: 'auto' });
      renderSources();
      changed();
      var rows = $('.source-row input[data-k="title"]', box);
      if (rows.length) rows[rows.length - 1].focus();
    });

    function pickFiles(multiple, cb) {
      var input = $('#f-src-file');
      input.multiple = multiple;
      input.value = '';
      input.onchange = function () {
        if (input.files.length) cb(input.files);
      };
      input.click();
    }

    function addSourceFiles(files) {
      uploadSources(files, function (res, file) {
        e.sources.push({ src: res.path, title: fileTitle(file.name), caption: '', type: 'auto' });
      });
    }

    function uploadSources(files, onEach) {
      var arr = Array.prototype.slice.call(files);
      var bar = $('#f-src-progress');
      bar.hidden = false;
      var done = 0;
      var next = function () {
        if (!arr.length) {
          bar.hidden = true;
          renderSources();
          changed();
          toast(done + ' file' + (done === 1 ? '' : 's') + ' uploaded');
          return;
        }
        var file = arr.shift();
        upload(file, 'sources', function (p) {
          $('div', bar).style.width = Math.round(p * 100) + '%';
        })
          .then(function (res) {
            onEach(res, file);
            done++;
            next();
          })
          .catch(function (err) {
            toast('Upload of ' + file.name + ' failed: ' + problem(err), true);
            next();
          });
      };
      next();
    }
  }

  // ============================================================== image
  function renderImage() {
    var e = current();
    var box = $('#f-image');
    if (!e || !box) return;
    var img = e.image || {};
    box.innerHTML =
      '<div class="image-row">' +
      '<div class="image-thumb">' +
      (img.src
        ? '<img src="' + esc(assetUrl(img.src)) + '" alt="">'
        : '<i class="fas fa-image"></i>') +
      '</div>' +
      '<div class="grow">' +
      '<div class="inline">' +
      '<input type="text" data-k="src" value="' +
      esc(img.src) +
      '" placeholder="Image URL or uploaded file" class="grow">' +
      '<button type="button" class="btn small" data-act="upload"><i class="fas fa-upload"></i> Upload</button>' +
      '<button type="button" class="btn small" data-act="existing"><i class="fas fa-folder-open"></i></button>' +
      (img.src
        ? '<button type="button" class="icon-btn danger" data-act="clear" title="Remove image"><i class="fas fa-trash"></i></button>'
        : '') +
      '</div>' +
      '<input type="text" data-k="alt" value="' +
      esc(img.alt) +
      '" placeholder="Alt text — describe the image for screen readers">' +
      '<input type="text" data-k="caption" value="' +
      esc(img.caption) +
      '" placeholder="Caption (optional, HTML allowed)">' +
      '<input type="text" data-k="link" value="' +
      esc(img.link) +
      '" placeholder="Link when clicked (optional)">' +
      '</div>' +
      '</div>' +
      '<input type="file" accept="image/*" hidden id="f-img-file">';

    box.oninput = function (ev) {
      var k = ev.target.getAttribute('data-k');
      if (!k) return;
      e.image = e.image || {};
      e.image[k] = ev.target.value;
      markDirty();
    };
    box.onchange = function (ev) {
      if (ev.target.getAttribute('data-k') === 'src') renderImage();
    };
    box.onclick = function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'clear') {
        delete e.image;
        renderImage();
        changed();
      }
      if (act === 'existing') {
        chooseUploaded('images').then(function (p) {
          if (!p) return;
          e.image = e.image || {};
          e.image.src = p;
          renderImage();
          changed();
        });
      }
      if (act === 'upload') {
        var input = $('#f-img-file');
        input.value = '';
        input.onchange = function () {
          if (!input.files[0]) return;
          upload(input.files[0], 'images')
            .then(function (res) {
              e.image = e.image || {};
              e.image.src = res.path;
              renderImage();
              changed();
            })
            .catch(function (err) {
              toast('Upload failed: ' + problem(err), true);
            });
        };
        input.click();
      }
    };
  }

  // ============================================================== links
  function renderLinks() {
    var e = current();
    var box = $('#f-links');
    if (!e || !box) return;
    e.links = e.links || [];
    box.innerHTML =
      '<ul class="link-list">' +
      e.links
        .map(function (l, i) {
          return (
            '<li data-i="' +
            i +
            '">' +
            '<input type="text" data-k="linkText" value="' +
            esc(l.linkText) +
            '" placeholder="Link text">' +
            '<input type="url" data-k="href" value="' +
            esc(l.href) +
            '" placeholder="https://…" class="grow">' +
            '<input type="text" data-k="extraText" value="' +
            esc(l.extraText) +
            '" placeholder="Extra text (optional)">' +
            '<button type="button" class="icon-btn" data-act="up"' +
            (i === 0 ? ' disabled' : '') +
            ' title="Move up"><i class="fas fa-arrow-up"></i></button>' +
            '<button type="button" class="icon-btn danger" data-act="remove" title="Remove"><i class="fas fa-trash"></i></button>' +
            '</li>'
          );
        })
        .join('') +
      '</ul>' +
      '<button type="button" class="btn small" data-act="add"><i class="fas fa-plus"></i> Add link</button>';
    box.oninput = function (ev) {
      var row = ev.target.closest('[data-i]');
      var k = ev.target.getAttribute('data-k');
      if (!row || !k) return;
      e.links[+row.getAttribute('data-i')][k] = ev.target.value;
      markDirty();
    };
    box.onclick = function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      var row = b.closest('[data-i]');
      var i = row ? +row.getAttribute('data-i') : -1;
      if (act === 'add') e.links.push({ href: '', linkText: '', extraText: '' });
      if (act === 'remove') e.links.splice(i, 1);
      if (act === 'up' && i > 0) e.links.splice(i - 1, 0, e.links.splice(i, 1)[0]);
      renderLinks();
      markDirty();
      if (act === 'add') {
        var last = $$('.link-list li', box).pop();
        if (last) $('input', last).focus();
      }
    };
  }

  // ============================================================== tags view
  function renderTagsView() {
    refreshGroupDatalist();
    var groups = {};
    var order = [];
    data.tags.forEach(function (t, idx) {
      var g = t.group || '';
      if (!groups[g]) {
        groups[g] = [];
        order.push(g);
      }
      groups[g].push(idx);
    });
    order.sort(function (a, b) {
      return (a === '') - (b === '');
    });

    $('#tag-groups').innerHTML =
      order
        .map(function (g) {
          return (
            '<div class="tag-admin-group" data-group="' +
            esc(g) +
            '">' +
            '<div class="tag-admin-head">' +
            (g
              ? '<i class="fas fa-folder"></i><input type="text" class="group-name" value="' +
                esc(g) +
                '" title="Rename group">'
              : '<i class="fas fa-folder-open"></i><strong>' +
                (order.length > 1 ? 'Ungrouped (shown as “Other”)' : 'Tags') +
                '</strong>') +
            '<span class="help">' +
            groups[g].length +
            ' tag' +
            (groups[g].length === 1 ? '' : 's') +
            '</span>' +
            '</div>' +
            '<ul class="tag-admin-list">' +
            groups[g]
              .map(function (idx, pos) {
                var t = data.tags[idx];
                var uses = tagUsage(t.name);
                return (
                  '<li data-idx="' +
                  idx +
                  '">' +
                  '<input type="text" class="tag-name" value="' +
                  esc(t.name) +
                  '" title="Rename tag">' +
                  '<input type="text" class="tag-group" value="' +
                  esc(t.group || '') +
                  '" placeholder="Group" list="group-options" title="Move to group">' +
                  '<span class="uses' +
                  (uses ? '' : ' zero') +
                  '">' +
                  uses +
                  ' entr' +
                  (uses === 1 ? 'y' : 'ies') +
                  '</span>' +
                  '<button type="button" class="icon-btn" data-act="up"' +
                  (pos === 0 ? ' disabled' : '') +
                  ' title="Move up"><i class="fas fa-arrow-up"></i></button>' +
                  '<button type="button" class="icon-btn" data-act="down"' +
                  (pos === groups[g].length - 1 ? ' disabled' : '') +
                  ' title="Move down"><i class="fas fa-arrow-down"></i></button>' +
                  '<button type="button" class="icon-btn danger" data-act="delete" title="Delete tag"><i class="fas fa-trash"></i></button>' +
                  '</li>'
                );
              })
              .join('') +
            '</ul></div>'
          );
        })
        .join('') || '<p class="help">No tags yet.</p>';
    renderCounts();
  }

  function renameTag(oldName, newName) {
    newName = newName.trim();
    if (!newName || newName === oldName) return false;
    if (newName.indexOf(',') >= 0) {
      toast('Tags cannot contain commas.', true);
      return false;
    }
    var exists = data.tags.some(function (t) {
      return t.name === newName;
    });
    if (
      exists &&
      !confirm('A tag called “' + newName + '” already exists. Merge “' + oldName + '” into it?')
    )
      return false;
    if (exists)
      data.tags = data.tags.filter(function (t) {
        return t.name !== oldName;
      });
    else
      data.tags.forEach(function (t) {
        if (t.name === oldName) t.name = newName;
      });
    data.entries.forEach(function (e) {
      var c = e.categories.map(function (x) {
        return x === oldName ? newName : x;
      });
      e.categories = c.filter(function (x, i) {
        return c.indexOf(x) === i;
      });
    });
    return true;
  }

  $('#tag-groups').addEventListener('change', function (ev) {
    var li = ev.target.closest('[data-idx]');
    if (ev.target.classList.contains('group-name')) {
      var oldG = ev.target.closest('[data-group]').getAttribute('data-group');
      var newG = ev.target.value.trim();
      data.tags.forEach(function (t) {
        if ((t.group || '') === oldG) t.group = newG;
      });
    } else if (li && ev.target.classList.contains('tag-name')) {
      var t = data.tags[+li.getAttribute('data-idx')];
      if (!renameTag(t.name, ev.target.value)) ev.target.value = t.name;
    } else if (li && ev.target.classList.contains('tag-group')) {
      var tag = data.tags[+li.getAttribute('data-idx')];
      tag.group = ev.target.value.trim();
      // move to the end of the list so it appears last in its new group
      data.tags.splice(+li.getAttribute('data-idx'), 1);
      data.tags.push(tag);
    } else return;
    renderTagsView();
    renderEntryList();
    markDirty();
  });

  $('#tag-groups').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (!b) return;
    var li = b.closest('[data-idx]');
    var idx = +li.getAttribute('data-idx');
    var act = b.getAttribute('data-act');
    var t = data.tags[idx];
    if (act === 'delete') {
      var uses = tagUsage(t.name);
      if (
        uses &&
        !confirm(
          'Delete tag “' +
            t.name +
            '”? It will be removed from ' +
            uses +
            ' entr' +
            (uses === 1 ? 'y' : 'ies') +
            '.',
        )
      )
        return;
      data.tags.splice(idx, 1);
      data.entries.forEach(function (e) {
        e.categories = e.categories.filter(function (c) {
          return c !== t.name;
        });
      });
    } else {
      // swap with the neighbouring tag in the same group
      var same = [];
      data.tags.forEach(function (x, i) {
        if ((x.group || '') === (t.group || '')) same.push(i);
      });
      var pos = same.indexOf(idx);
      var other = same[act === 'up' ? pos - 1 : pos + 1];
      if (other === undefined) return;
      data.tags[idx] = data.tags[other];
      data.tags[other] = t;
    }
    renderTagsView();
    renderEntryList();
    markDirty();
  });

  $('#add-tag').addEventListener('click', addTagFromTagsView);
  $('#new-tag-name').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') addTagFromTagsView();
  });
  function addTagFromTagsView() {
    var name = $('#new-tag-name').value.trim();
    if (
      data.tags.some(function (t) {
        return t.name === name;
      })
    ) {
      toast('That tag already exists.', true);
      return;
    }
    var err = addTag(name, $('#new-tag-group').value.trim());
    if (err) {
      toast(err, true);
      return;
    }
    $('#new-tag-name').value = '';
    $('#new-tag-name').focus();
    renderTagsView();
    markDirty();
  }

  // ============================================================== settings
  function renderSettings() {
    var f = $('#settings-form');
    var s = data.settings;
    $$('[name]', f).forEach(function (el) {
      if (el.type === 'checkbox') el.checked = s[el.name] !== false;
      else el.value = s[el.name] || (el.name === 'sortDirection' ? 'asc' : '');
    });
  }
  $('#settings-form').addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el.name) return;
    data.settings[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    markDirty();
  });
  $('#settings-form').addEventListener('submit', function (e) {
    e.preventDefault();
  });

  // ============================================================== global
  $('#save-btn').addEventListener('click', save);
  $('#autosave').addEventListener('change', function () {
    if (this.checked && dirty) save();
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
    if (e.key === 'Escape')
      $$('.modal').forEach(function (m) {
        if (!m.hidden) closeModal(m);
      });
  });
  window.addEventListener('beforeunload', function (e) {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  load();
})();
