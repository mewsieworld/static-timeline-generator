/* ==========================================================================
   Timeline site script
   - Tag filtering (include / exclude, any / all), reflected in the URL so filtered views can
     be shared.
   - Source document viewer (zoomable images, PDFs).
   ========================================================================== */
(function () {
  'use strict';

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  /* ------------------------------------------------------------------------
     Layout
     ------------------------------------------------------------------------ */
  function show(el) {
    el.style.display = '';
    el.setAttribute('aria-hidden', 'false');
  }

  function hide(el) {
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
  }

  function reflowEntries() {
    var entries = $$('.timeline-entry[aria-hidden="false"]');
    entries.forEach(function (entry, i) {
      entry.classList.remove('odd', 'even', 'first');
      if (i === 0) entry.classList.add('first');
      entry.classList.add(i % 2 === 0 ? 'even' : 'odd');
    });
    return entries.length;
  }

  /* ------------------------------------------------------------------------
     Tag filtering
     ------------------------------------------------------------------------ */
  var state = { include: [], exclude: [], mode: 'any' };

  function entryTags(entry) {
    var raw = entry.getAttribute('data-category') || '';
    return raw.split(',').filter(function (t) {
      return t.length > 0;
    });
  }

  function entryMatches(tags) {
    for (var i = 0; i < state.exclude.length; i++) {
      if (tags.indexOf(state.exclude[i]) >= 0) return false;
    }
    if (!state.include.length) return true;
    var test = function (t) {
      return tags.indexOf(t) >= 0;
    };
    return state.mode === 'all' ? state.include.every(test) : state.include.some(test);
  }

  function setTagState(tag, newState) {
    state.include = state.include.filter(function (t) {
      return t !== tag;
    });
    state.exclude = state.exclude.filter(function (t) {
      return t !== tag;
    });
    if (newState === 'include') state.include.push(tag);
    if (newState === 'exclude') state.exclude.push(tag);
  }

  function tagState(tag) {
    if (state.include.indexOf(tag) >= 0) return 'include';
    if (state.exclude.indexOf(tag) >= 0) return 'exclude';
    return 'off';
  }

  function chipHtml(tag, kind) {
    var span = document.createElement('span');
    span.className = 'summary-chip ' + kind;
    span.setAttribute('data-tag', tag);
    span.title = 'Remove this filter';
    span.setAttribute('role', 'button');
    span.tabIndex = 0;
    span.innerHTML =
      '<i class="fas ' +
      (kind === 'include' ? 'fa-check' : 'fa-ban') +
      '" aria-hidden="true"></i> ';
    span.appendChild(document.createTextNode(tag));
    var x = document.createElement('i');
    x.className = 'fas fa-xmark summary-remove';
    x.setAttribute('aria-hidden', 'true');
    span.appendChild(x);
    return span;
  }

  function applyFilters(updateUrl) {
    var entries = $$('.timeline-entry');
    entries.forEach(function (entry) {
      if (entryMatches(entryTags(entry))) show(entry);
      else hide(entry);
    });
    var visible = reflowEntries();

    // Chip states
    $$('.tag-chip').forEach(function (chip) {
      var s = tagState(chip.getAttribute('data-tag'));
      chip.setAttribute('data-state', s);
      $('.tag-include', chip).setAttribute('aria-pressed', s === 'include' ? 'true' : 'false');
      $('.tag-exclude', chip).setAttribute('aria-pressed', s === 'exclude' ? 'true' : 'false');
    });
    $$('.entry-tag').forEach(function (btn) {
      btn.setAttribute('data-state', tagState(btn.getAttribute('data-tag')));
    });
    $$('.match-btn').forEach(function (btn) {
      var on = btn.getAttribute('data-mode') === state.mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // Summary
    var active = $('.filter-active');
    var count = $('.filter-count');
    var clear = $('.filter-clear');
    var hasFilters = state.include.length + state.exclude.length > 0;
    if (active) {
      active.innerHTML = '';
      state.include.forEach(function (t) {
        active.appendChild(chipHtml(t, 'include'));
      });
      state.exclude.forEach(function (t) {
        active.appendChild(chipHtml(t, 'exclude'));
      });
    }
    if (count) {
      count.textContent = hasFilters
        ? 'Showing ' + visible + ' of ' + entries.length + ' entries'
        : entries.length + ' entries';
    }
    if (clear) clear.hidden = !hasFilters;
    var noResults = $('.no-results');
    if (noResults) noResults.hidden = visible > 0;

    if (updateUrl) writeUrl();
  }

  function writeUrl() {
    if (!window.history || !window.history.replaceState || typeof URLSearchParams === 'undefined') {
      return;
    }
    var params = new URLSearchParams(window.location.search);
    params.delete('show');
    params.delete('hide');
    params.delete('match');
    if (state.include.length) params.set('show', state.include.join(','));
    if (state.exclude.length) params.set('hide', state.exclude.join(','));
    if (state.mode === 'all' && state.include.length > 1) params.set('match', 'all');
    var qs = params.toString();
    window.history.replaceState(
      null,
      '',
      window.location.pathname + (qs ? '?' + qs : '') + window.location.hash,
    );
  }

  function readUrl() {
    if (typeof URLSearchParams === 'undefined') return;
    var known = $$('.tag-chip').map(function (c) {
      return c.getAttribute('data-tag');
    });
    var params = new URLSearchParams(window.location.search);
    var split = function (v) {
      return (v || '').split(',').filter(function (t) {
        return known.indexOf(t) >= 0;
      });
    };
    state.include = split(params.get('show'));
    state.exclude = split(params.get('hide')).filter(function (t) {
      return state.include.indexOf(t) < 0;
    });
    state.mode = params.get('match') === 'all' ? 'all' : 'any';
  }

  function setPanelOpen(open) {
    var panel = $('#filter-panel');
    var toggle = $('.filter-toggle');
    if (!panel || !toggle) return;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.classList.toggle('open', open);
  }

  function initFilters() {
    var toggle = $('.filter-toggle');
    if (!toggle) {
      reflowEntries();
      return;
    }
    toggle.addEventListener('click', function () {
      setPanelOpen($('#filter-panel').hidden);
    });

    $$('.tag-chip').forEach(function (chip) {
      var tag = chip.getAttribute('data-tag');
      $('.tag-include', chip).addEventListener('click', function () {
        setTagState(tag, tagState(tag) === 'include' ? 'off' : 'include');
        applyFilters(true);
      });
      $('.tag-exclude', chip).addEventListener('click', function () {
        setTagState(tag, tagState(tag) === 'exclude' ? 'off' : 'exclude');
        applyFilters(true);
      });
    });

    $$('.match-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.getAttribute('data-mode');
        applyFilters(true);
      });
    });

    $('.filter-clear').addEventListener('click', function () {
      state.include = [];
      state.exclude = [];
      applyFilters(true);
    });

    // Clicking an active-filter chip in the summary removes it.
    var active = $('.filter-active');
    var removeChip = function (e) {
      var chip = e.target.closest ? e.target.closest('.summary-chip') : null;
      if (!chip) return;
      if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      setTagState(chip.getAttribute('data-tag'), 'off');
      applyFilters(true);
    };
    active.addEventListener('click', removeChip);
    active.addEventListener('keydown', removeChip);

    // Tags on entries: click to show only that tag (click again to undo).
    $$('.entry-tag').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tag = btn.getAttribute('data-tag');
        if (tagState(tag) === 'include' && state.include.length === 1) {
          state.include = [];
        } else {
          state.include = [tag];
          state.exclude = state.exclude.filter(function (t) {
            return t !== tag;
          });
        }
        applyFilters(true);
        var wrapper = $('.timeline-filter-wrapper');
        if (wrapper && wrapper.scrollIntoView) wrapper.scrollIntoView({ behavior: 'smooth' });
      });
    });

    readUrl();
    applyFilters(false);
  }

  /* ------------------------------------------------------------------------
     Source document viewer
     ------------------------------------------------------------------------ */
  var viewer = {
    el: null,
    stage: null,
    items: [],
    index: 0,
    lastFocus: null,
    // image transform
    scale: 1,
    x: 0,
    y: 0,
    img: null,
    pointers: {},
    pinchStart: null,
    drag: null,
  };

  var MIN_SCALE = 0.1;
  var MAX_SCALE = 12;

  function clampScale(s) {
    return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));
  }

  function applyTransform() {
    if (!viewer.img) return;
    viewer.img.style.transform =
      'translate(' + viewer.x + 'px,' + viewer.y + 'px) scale(' + viewer.scale + ')';
    $('.viewer-zoom-level', viewer.el).textContent = Math.round(viewer.scale * 100) + '%';
    viewer.stage.classList.toggle('zoomed', viewer.scale > fitScale() + 0.001);
  }

  function fitScale() {
    if (!viewer.img || !viewer.img.naturalWidth) return 1;
    var r = viewer.stage.getBoundingClientRect();
    var pad = 24;
    return Math.min(
      1,
      (r.width - pad * 2) / viewer.img.naturalWidth,
      (r.height - pad * 2) / viewer.img.naturalHeight,
    );
  }

  function fit() {
    if (!viewer.img || !viewer.img.naturalWidth) return;
    var r = viewer.stage.getBoundingClientRect();
    viewer.scale = fitScale();
    viewer.x = (r.width - viewer.img.naturalWidth * viewer.scale) / 2;
    viewer.y = (r.height - viewer.img.naturalHeight * viewer.scale) / 2;
    applyTransform();
  }

  // Zoom keeping the point (cx, cy) — in stage coordinates — fixed on screen.
  function zoomAt(newScale, cx, cy) {
    newScale = clampScale(newScale);
    var k = newScale / viewer.scale;
    viewer.x = cx - (cx - viewer.x) * k;
    viewer.y = cy - (cy - viewer.y) * k;
    viewer.scale = newScale;
    applyTransform();
  }

  function zoomCenter(factor) {
    var r = viewer.stage.getBoundingClientRect();
    zoomAt(viewer.scale * factor, r.width / 2, r.height / 2);
  }

  function stagePoint(e) {
    var r = viewer.stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // Turn normal YouTube / Vimeo page links into their embeddable player URLs.
  function embedUrl(src) {
    var m = src.match(
      /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/i,
    );
    if (m) return 'https://www.youtube-nocookie.com/embed/' + m[1];
    m = src.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (m) return 'https://player.vimeo.com/video/' + m[1];
    return src;
  }

  /* An entry cited as a source is previewed in the popup: a copy of that entry's card, with an
     optional "Jump to entry" button underneath. */
  function findEntry(id) {
    var found = null;
    $$('.timeline-entry').forEach(function (el) {
      if (!found && el.getAttribute('data-entry-id') === id) found = el;
    });
    return found;
  }

  function renderEntryPreview(item, stage) {
    var wrap = document.createElement('div');
    wrap.className = 'viewer-entry';
    var original = findEntry(item.entry);
    if (!original) {
      wrap.innerHTML = '<p class="viewer-error">This entry could not be found.</p>';
      stage.appendChild(wrap);
      return;
    }
    var card = document.createElement('div');
    card.className = 'viewer-entry-card';
    var icon = $('.timeline-icon', original);
    var desc = $('.timeline-description', original).cloneNode(true);
    // The copy must not repeat the page's anchors, and its tag buttons are just labels here.
    $$('h2 > a[id]', desc).forEach(function (a) {
      a.parentNode.removeChild(a);
    });
    $$('[id]', desc).forEach(function (el) {
      el.removeAttribute('id');
    });
    $$('.entry-tag', desc).forEach(function (b) {
      var label = document.createElement('span');
      label.className = 'entry-tag';
      label.textContent = b.textContent;
      b.parentNode.replaceChild(label, b);
    });
    if (icon) card.appendChild(icon.cloneNode(true));
    card.appendChild(desc);
    wrap.appendChild(card);
    var jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'viewer-jump';
    jump.setAttribute('data-action', 'jump');
    jump.innerHTML = 'Jump to entry <i class="fas fa-arrow-down" aria-hidden="true"></i>';
    wrap.appendChild(jump);
    stage.appendChild(wrap);
    wrap.scrollTop = 0;
  }

  // Close the popup and scroll to the entry on the timeline (clearing tag filters if they hide it).
  function jumpToEntry(id) {
    var el = findEntry(id);
    if (!el) return;
    if (!viewer.el.hidden) closeViewer();
    if (el.style.display === 'none') {
      state.include = [];
      state.exclude = [];
      applyFilters(true);
    }
    if (window.history && history.replaceState)
      history.replaceState(null, '', location.pathname + location.search + '#' + id);
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var anchor = $('h2 > a[id]', el);
    if (anchor && anchor.focus) anchor.focus({ preventScroll: true });
    el.classList.remove('entry-flash');
    void el.offsetWidth; // restart the highlight animation
    el.classList.add('entry-flash');
    setTimeout(function () {
      el.classList.remove('entry-flash');
    }, 2600);
  }

  // The sources next to `link` that open in the popup (audio plays in place instead).
  function poppable(link) {
    return $$('.source-link', link.closest('.entry-sources')).filter(function (a) {
      return a === link || a.getAttribute('data-source-type') !== 'audio';
    });
  }

  /* ------------------------------------------------------------------------
     Audio plays right under its link, without a popup
     ------------------------------------------------------------------------ */
  function toggleInlineAudio(link) {
    var holder = link.parentNode;
    var player = $('audio.inline-audio', holder);
    if (!player) {
      player = document.createElement('audio');
      player.className = 'inline-audio';
      player.controls = true;
      player.preload = 'metadata';
      player.src = link.getAttribute('href');
      player.setAttribute('aria-label', link.getAttribute('data-source-title') || 'Audio');
      player.addEventListener('error', function () {
        var msg = document.createElement('span');
        msg.className = 'inline-audio-error';
        msg.innerHTML =
          'This audio could not be played here. <a href="' +
          link.getAttribute('href') +
          '" target="_blank">Open it in a new tab</a>.';
        if (player.parentNode) player.parentNode.replaceChild(msg, player);
      });
      holder.appendChild(player);
    }
    if (player.paused) {
      var p = player.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      player.pause();
    }
  }

  /* ------------------------------------------------------------------------
     While audio or video plays, the rest of the page is greyed out. Still bright: the entry
     that's playing, the video window, and (when tag filters are on) the shown entries that
     share one of the filtered tags with the playing entry.
     ------------------------------------------------------------------------ */
  function mediaOwner(media) {
    if (viewer.el && viewer.el.contains(media)) {
      var item = viewer.items[viewer.index];
      if (item && item.type === 'entry') return findEntry(item.entry);
      return viewer.owner || null;
    }
    return media.closest ? media.closest('.timeline-entry') : null;
  }

  function startMediaFocus(media) {
    var owner = mediaOwner(media);
    var related = owner
      ? entryTags(owner).filter(function (t) {
          return state.include.indexOf(t) >= 0;
        })
      : [];
    $$('.timeline-entry').forEach(function (el) {
      var keep =
        el === owner ||
        (related.length > 0 &&
          el.style.display !== 'none' &&
          entryTags(el).some(function (t) {
            return related.indexOf(t) >= 0;
          }));
      el.classList.toggle('media-keep', !!keep);
    });
    document.documentElement.classList.add('media-focus');
  }

  function stopMediaFocus() {
    var stillPlaying = $$('audio, video').some(function (m) {
      return !m.paused && !m.ended;
    });
    if (stillPlaying) return;
    document.documentElement.classList.remove('media-focus');
    $$('.media-keep').forEach(function (el) {
      el.classList.remove('media-keep');
    });
  }

  function initMediaFocus() {
    var isMedia = function (el) {
      return el && (el.tagName === 'AUDIO' || el.tagName === 'VIDEO');
    };
    // Media events don't bubble, so listen in the capture phase.
    document.addEventListener(
      'play',
      function (e) {
        if (!isMedia(e.target)) return;
        $$('audio, video').forEach(function (m) {
          if (m !== e.target && !m.paused) m.pause(); // one at a time
        });
        startMediaFocus(e.target);
      },
      true,
    );
    ['pause', 'ended'].forEach(function (type) {
      document.addEventListener(
        type,
        function (e) {
          if (isMedia(e.target)) stopMediaFocus();
        },
        true,
      );
    });
  }

  /* ------------------------------------------------------------------------
     Hover peeks (mouse only): a small preview of a cited entry, a pop-out icon for documents
     that open in the popup, a play icon for audio, and "Open in New Tab" for outside links.
     ------------------------------------------------------------------------ */
  var peek = { el: null, target: null };

  function peekCard(original) {
    var card = document.createElement('div');
    card.className = 'peek-card';
    if (!original) {
      card.textContent = 'This entry could not be found.';
      return card;
    }
    var icon = $('.timeline-icon', original);
    var desc = $('.timeline-description', original).cloneNode(true);
    $$('h2 > a[id], .entry-sources, .entry-tags, ul, .linkMirrors', desc).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    $$('[id]', desc).forEach(function (el) {
      el.removeAttribute('id');
    });
    if (icon) card.appendChild(icon.cloneNode(true));
    card.appendChild(desc);
    return card;
  }

  function peekContent(a) {
    var node = document.createElement('div');
    if (a.classList.contains('source-entry') || a.classList.contains('entry-jump')) {
      var id = a.getAttribute('data-source-entry') || a.getAttribute('data-jump');
      return { kind: 'peek-entry', node: peekCard(findEntry(id)) };
    }
    if (a.classList.contains('source-link')) {
      var audio = a.getAttribute('data-source-type') === 'audio';
      node.innerHTML =
        '<i class="fas ' +
        (audio ? 'fa-play' : 'fa-up-right-and-down-left-from-center') +
        '" aria-hidden="true"></i>';
      return { kind: 'peek-icon', node: node };
    }
    if (a.getAttribute('target') === '_blank') {
      node.innerHTML =
        '<i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i> Open in New Tab';
      return { kind: 'peek-text', node: node };
    }
    return null;
  }

  function movePeek(e) {
    var el = peek.el;
    var w = el.offsetWidth;
    var h = el.offsetHeight;
    var x = e.clientX + 16;
    var y = e.clientY + 18;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - 12;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - 12;
    el.style.left = Math.max(8, x) + 'px';
    el.style.top = Math.max(8, y) + 'px';
  }

  function hidePeek() {
    peek.target = null;
    if (peek.el) peek.el.hidden = true;
  }

  function initPeek() {
    if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
    peek.el = document.createElement('div');
    peek.el.className = 'hover-peek';
    peek.el.hidden = true;
    peek.el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(peek.el);
    document.addEventListener('mouseover', function (e) {
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      if (a === peek.target) return;
      var content = a ? peekContent(a) : null;
      if (!content) return hidePeek();
      peek.target = a;
      peek.el.innerHTML = '';
      peek.el.className = 'hover-peek ' + content.kind;
      peek.el.appendChild(content.node);
      peek.el.hidden = false;
      movePeek(e);
    });
    document.addEventListener('mousemove', function (e) {
      if (peek.target) movePeek(e);
    });
    document.addEventListener('mouseout', function (e) {
      if (peek.target && !(e.relatedTarget && peek.target.contains(e.relatedTarget))) hidePeek();
    });
    document.addEventListener('click', hidePeek, true);
    window.addEventListener('scroll', hidePeek, true);
  }

  // What the viewer needs to know about a source link.
  function linkItem(a) {
    return {
      src: a.getAttribute('href'),
      type: a.getAttribute('data-source-type'),
      title: a.getAttribute('data-source-title'),
      caption: a.getAttribute('data-source-caption'),
      entry: a.getAttribute('data-source-entry'),
    };
  }

  function renderItem() {
    var item = viewer.items[viewer.index];
    var stage = viewer.stage;
    stage.innerHTML = '';
    viewer.img = null;
    viewer.el.setAttribute('data-type', item.type);
    var windowed = item.type === 'video';
    document.documentElement.classList.toggle('viewer-windowed', windowed);
    viewer.el.setAttribute('aria-modal', windowed ? 'false' : 'true');

    $('.viewer-title', viewer.el).textContent = item.title;
    $('.viewer-position', viewer.el).textContent =
      viewer.items.length > 1 ? viewer.index + 1 + ' / ' + viewer.items.length : '';
    var caption = $('.viewer-caption', viewer.el);
    caption.textContent = item.caption;
    caption.hidden = !item.caption;
    $('.viewer-open', viewer.el).href = item.src;
    $('.viewer-nav.prev', viewer.el).hidden = viewer.items.length < 2;
    $('.viewer-nav.next', viewer.el).hidden = viewer.items.length < 2;

    if (item.type === 'image') {
      var img = document.createElement('img');
      img.className = 'viewer-image';
      img.alt = item.title;
      img.draggable = false;
      img.addEventListener('load', fit);
      img.addEventListener('error', function () {
        stage.innerHTML =
          '<p class="viewer-error">This image could not be loaded. <a href="' +
          item.src +
          '" target="_blank">Open it directly</a>.</p>';
      });
      img.src = item.src;
      viewer.img = img;
      stage.appendChild(img);
      if (img.complete && img.naturalWidth) fit();
    } else if (item.type === 'video' || item.type === 'audio') {
      var media = document.createElement(item.type);
      media.className = 'viewer-' + item.type;
      media.controls = true;
      media.preload = 'metadata';
      media.src = item.src;
      media.addEventListener('error', function () {
        stage.innerHTML =
          '<p class="viewer-error">This ' +
          item.type +
          ' could not be played in your browser. <a href="' +
          item.src +
          '" target="_blank">Open it directly</a>.</p>';
      });
      if (item.type === 'audio') {
        var wrap = document.createElement('div');
        wrap.className = 'viewer-audio-wrap';
        wrap.innerHTML =
          '<i class="fas fa-music viewer-audio-icon" aria-hidden="true"></i>' +
          '<p class="viewer-audio-title"></p>';
        $('.viewer-audio-title', wrap).textContent = item.title;
        wrap.appendChild(media);
        stage.appendChild(wrap);
      } else {
        stage.appendChild(media);
      }
    } else if (item.type === 'entry') {
      renderEntryPreview(item, stage);
    } else {
      // PDFs (and other documents / YouTube / Vimeo) use the browser's own viewer, which has
      // its own zoom, page navigation and search.
      var frame = document.createElement('iframe');
      frame.className = 'viewer-frame';
      frame.title = item.title;
      frame.src = item.type === 'embed' ? embedUrl(item.src) : item.src;
      frame.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
      frame.setAttribute('allowfullscreen', '');
      stage.appendChild(frame);
      var note = document.createElement('p');
      note.className = 'viewer-frame-note';
      note.innerHTML =
        'Not displaying? <a href="' +
        item.src +
        '" target="_blank">Open the document in a new tab</a>.';
      stage.appendChild(note);
    }
  }

  function openViewer(items, index) {
    viewer.items = items;
    viewer.index = index;
    viewer.lastFocus = document.activeElement;
    viewer.el.hidden = false;
    document.documentElement.classList.add('viewer-open');
    renderItem();
    $('[data-action="close"]', viewer.el).focus();
  }

  function closeViewer() {
    viewer.el.hidden = true;
    viewer.stage.innerHTML = '';
    viewer.img = null;
    document.documentElement.classList.remove('viewer-open');
    document.documentElement.classList.remove('viewer-windowed');
    stopMediaFocus();
    if (viewer.lastFocus && viewer.lastFocus.focus) viewer.lastFocus.focus();
  }

  function step(delta) {
    if (viewer.items.length < 2) return;
    viewer.index = (viewer.index + delta + viewer.items.length) % viewer.items.length;
    renderItem();
  }

  function initViewer() {
    viewer.el = $('#viewer');
    if (!viewer.el) return;
    viewer.stage = $('.viewer-stage', viewer.el);

    // Open from source links
    $$('.source-link').forEach(function (link) {
      link.addEventListener('click', function (e) {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return; // let new-tab clicks through
        e.preventDefault();
        if (link.getAttribute('data-source-type') === 'audio') return toggleInlineAudio(link);
        var siblings = poppable(link);
        viewer.owner = link.closest('.timeline-entry');
        openViewer(siblings.map(linkItem), siblings.indexOf(link));
      });
    });

    // "Jump to entry" links under citations
    document.addEventListener('click', function (e) {
      var jump = e.target.closest ? e.target.closest('.entry-jump') : null;
      if (!jump || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      jumpToEntry(jump.getAttribute('data-jump'));
    });

    // Toolbar / nav buttons
    viewer.el.addEventListener('click', function (e) {
      // A source listed inside a previewed entry opens right here in the popup.
      var inner = e.target.closest ? e.target.closest('.viewer-entry .source-link') : null;
      if (inner && !(e.ctrlKey || e.metaKey || e.shiftKey)) {
        e.preventDefault();
        if (inner.getAttribute('data-source-type') === 'audio') return toggleInlineAudio(inner);
        var current = viewer.items[viewer.index];
        if (current && current.type === 'entry') viewer.owner = findEntry(current.entry);
        var group = poppable(inner);
        viewer.items = group.map(linkItem);
        viewer.index = group.indexOf(inner);
        renderItem();
        return;
      }
      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) {
        // Clicking the dark backdrop around a PDF closes it
        if (e.target === viewer.el) closeViewer();
        return;
      }
      var action = btn.getAttribute('data-action');
      if (action === 'close') closeViewer();
      else if (action === 'prev') step(-1);
      else if (action === 'next') step(1);
      else if (action === 'zoom-in') zoomCenter(1.25);
      else if (action === 'zoom-out') zoomCenter(0.8);
      else if (action === 'zoom-fit') fit();
      else if (action === 'jump') jumpToEntry(viewer.items[viewer.index].entry);
    });

    // Keyboard
    document.addEventListener('keydown', function (e) {
      if (viewer.el.hidden) return;
      // Arrow keys seek inside a focused audio/video player; don't hijack them there.
      var inMedia = e.target && (e.target.tagName === 'VIDEO' || e.target.tagName === 'AUDIO');
      if (e.key === 'Escape') closeViewer();
      else if (inMedia) return;
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
      else if (viewer.img && (e.key === '+' || e.key === '=')) zoomCenter(1.25);
      else if (viewer.img && (e.key === '-' || e.key === '_')) zoomCenter(0.8);
      else if (viewer.img && e.key === '0') fit();
      else if (e.key === 'Tab') {
        // keep focus inside the dialog
        var focusable = $$('button:not([hidden]), a[href]', viewer.el).filter(function (el) {
          return el.offsetParent !== null;
        });
        if (!focusable.length) return;
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    // Mouse wheel zoom
    viewer.stage.addEventListener(
      'wheel',
      function (e) {
        if (!viewer.img) return;
        e.preventDefault();
        var p = stagePoint(e);
        zoomAt(viewer.scale * Math.exp(-e.deltaY * 0.0015), p.x, p.y);
      },
      { passive: false },
    );

    // Double click / double tap: toggle between fit and 2x at that point
    viewer.stage.addEventListener('dblclick', function (e) {
      if (!viewer.img) return;
      var p = stagePoint(e);
      if (viewer.scale > fitScale() + 0.01) fit();
      else zoomAt(Math.max(fitScale() * 2.5, 1), p.x, p.y);
    });

    // Drag to pan, two-finger pinch to zoom
    viewer.stage.addEventListener('pointerdown', function (e) {
      if (!viewer.img) return;
      viewer.stage.setPointerCapture(e.pointerId);
      viewer.pointers[e.pointerId] = stagePoint(e);
      var ids = Object.keys(viewer.pointers);
      if (ids.length === 1) {
        viewer.drag = { px: e.clientX, py: e.clientY, x: viewer.x, y: viewer.y };
        viewer.stage.classList.add('dragging');
      } else if (ids.length === 2) {
        var a = viewer.pointers[ids[0]];
        var b = viewer.pointers[ids[1]];
        viewer.drag = null;
        viewer.pinchStart = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          scale: viewer.scale,
        };
      }
    });
    viewer.stage.addEventListener('pointermove', function (e) {
      if (!viewer.img || !viewer.pointers[e.pointerId]) return;
      viewer.pointers[e.pointerId] = stagePoint(e);
      var ids = Object.keys(viewer.pointers);
      if (ids.length === 2 && viewer.pinchStart) {
        var a = viewer.pointers[ids[0]];
        var b = viewer.pointers[ids[1]];
        var dist = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt(
          viewer.pinchStart.scale * (dist / viewer.pinchStart.dist),
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
        );
      } else if (viewer.drag) {
        viewer.x = viewer.drag.x + (e.clientX - viewer.drag.px);
        viewer.y = viewer.drag.y + (e.clientY - viewer.drag.py);
        applyTransform();
      }
    });
    var endPointer = function (e) {
      delete viewer.pointers[e.pointerId];
      if (Object.keys(viewer.pointers).length < 2) viewer.pinchStart = null;
      if (!Object.keys(viewer.pointers).length) {
        viewer.drag = null;
        viewer.stage.classList.remove('dragging');
      }
    };
    viewer.stage.addEventListener('pointerup', endPointer);
    viewer.stage.addEventListener('pointercancel', endPointer);

    window.addEventListener('resize', function () {
      if (!viewer.el.hidden && viewer.img) fit();
    });
  }

  /* ------------------------------------------------------------------------ */
  function onload() {
    document.documentElement.classList.remove('no-js');
    initFilters();
    initViewer();
    initMediaFocus();
    initPeek();
    document.removeEventListener('DOMContentLoaded', onload);
  }

  if (document.readyState !== 'loading') onload();
  else document.addEventListener('DOMContentLoaded', onload);
})();
