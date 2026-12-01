// LoopCasts Minimalist Live Demo Studio, 3-Tab Controller, Clear Pause/Countdown, & Live EPC QR / KBC Lab (strict CSP).
(function () {
  'use strict';

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Clean 3-Tab Demo Lab switcher
  var tabBtns = document.querySelectorAll('[data-demo-tab]');
  var tabPanels = document.querySelectorAll('[data-demo-panel]');
  function activateTab(key) {
    Array.prototype.forEach.call(tabBtns, function (b) {
      var active = b.getAttribute('data-demo-tab') === key;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Array.prototype.forEach.call(tabPanels, function (p) {
      p.hidden = p.getAttribute('data-demo-panel') !== key;
    });
  }
  Array.prototype.forEach.call(tabBtns, function (btn) {
    btn.addEventListener('click', function () {
      activateTab(btn.getAttribute('data-demo-tab'));
    });
  });

  var studio = document.querySelector('[data-demo-studio]');
  if (!studio || !window.fetch) { return; }

  var csrf = studio.getAttribute('data-csrf') || '';
  var startBtn = studio.querySelector('[data-demo-play]');
  var pauseBtns = studio.querySelectorAll('[data-demo-pause]');
  var prevBtns = studio.querySelectorAll('[data-demo-prev]');
  var nextBtns = studio.querySelectorAll('[data-demo-next]');
  var speedBtn = studio.querySelector('[data-demo-speed]');
  var cleanBtn = studio.querySelector('[data-demo-clean]');
  var progressFill = studio.querySelector('[data-demo-progress]');
  var countdownEl = studio.querySelector('[data-demo-countdown]');
  var statusBadge = studio.querySelector('[data-demo-status]');
  var chButtons = studio.querySelectorAll('[data-demo-chapter]');
  var nodeEls = studio.querySelectorAll('[data-map-node]');
  var edgeEls = studio.querySelectorAll('[data-map-edge]');

  var titleEl = studio.querySelector('[data-stage-title]');
  var subEl = studio.querySelector('[data-stage-sub]');
  var storyEl = studio.querySelector('[data-stage-story]');
  var mediaEl = studio.querySelector('[data-stage-media]');
  var linksEl = studio.querySelector('[data-stage-links]');
  var logEl = studio.querySelector('[data-stage-log]');
  var rawEl = studio.querySelector('[data-stage-raw]');
  var msEl = studio.querySelector('[data-stage-ms]');

  var TOTAL_CHAPTERS = 7;
  var currentChapter = 0;
  var autoPlaying = false;
  var paused = false;
  var busy = false;
  var tickIv = 0;
  var remainingMs = 0;
  var totalDelayMs = 0;
  var typeTimer = 0;
  var speeds = [
    { label: '1x pace', mult: 1.0 },
    { label: '0.75x slow', mult: 1.45 },
    { label: '1.5x fast', mult: 0.65 }
  ];
  var chapterBaseMs = { 1: 7000, 2: 8500, 3: 8500, 4: 8000, 5: 9000, 6: 9500, 7: 8500 };
  var speedIdx = 0;
  var completed = {};

  function clearEl(el) {
    if (!el) { return; }
    while (el.firstChild) { el.removeChild(el.firstChild); }
  }

  function stopCountdown() {
    if (tickIv) { window.clearInterval(tickIv); tickIv = 0; }
  }

  function setStatus(text, state) {
    if (!statusBadge) { return; }
    statusBadge.textContent = text;
    statusBadge.classList.remove('is-playing', 'is-paused', 'is-busy');
    if (state === 'playing') { statusBadge.classList.add('is-playing'); }
    else if (state === 'paused') { statusBadge.classList.add('is-paused'); }
    else if (state === 'busy') { statusBadge.classList.add('is-busy'); }
  }

  function setProgress(pct) {
    if (!progressFill) { return; }
    var c = Math.max(0, Math.min(100, pct));
    progressFill.style.setProperty('--demo-progress', c.toFixed(1) + '%');
  }

  function setCountdownText(txt) {
    if (countdownEl) { countdownEl.textContent = txt; }
  }

  function updateControls() {
    studio.classList.toggle('is-paused', !!(autoPlaying && paused));
    Array.prototype.forEach.call(pauseBtns, function (btn) {
      btn.disabled = !autoPlaying;
      btn.textContent = paused ? '\u25B6 Resume' : '\u23F8 Pause';
      btn.classList.toggle('demo-btn-resume', !!(autoPlaying && paused));
    });
    Array.prototype.forEach.call(nextBtns, function (btn) { btn.disabled = busy; });
    Array.prototype.forEach.call(prevBtns, function (btn) { btn.disabled = busy; });
    if (startBtn) {
      startBtn.disabled = busy;
      startBtn.textContent = autoPlaying ? 'Restart 7-Chapter Story' : 'Run 7-Chapter Backend Story';
    }
    if (speedBtn) {
      speedBtn.textContent = speeds[speedIdx].label;
    }
  }

  function typeStory(text) {
    if (typeTimer) { window.clearInterval(typeTimer); typeTimer = 0; }
    if (!storyEl) { return; }
    var full = String(text || '');
    if (reduced || !full.length) {
      storyEl.textContent = full;
      return;
    }
    storyEl.textContent = '';
    var idx = 0;
    typeTimer = window.setInterval(function () {
      idx += 2;
      if (idx >= full.length) {
        storyEl.textContent = full;
        window.clearInterval(typeTimer);
        typeTimer = 0;
      } else {
        storyEl.textContent = full.slice(0, idx);
      }
    }, 18);
  }

  function highlightMap(activeNodes, activeEdges, telemetry) {
    var nodeSet = {};
    (activeNodes || []).forEach(function (id) { nodeSet[id] = true; });
    var edgeSet = {};
    (activeEdges || []).forEach(function (id) { edgeSet[id] = true; });

    Array.prototype.forEach.call(nodeEls, function (el) {
      var id = el.getAttribute('data-map-node');
      el.classList.toggle('is-active', !!nodeSet[id]);
      if (telemetry && telemetry[id]) {
        var t = telemetry[id];
        el.classList.toggle('is-ok', !!t.ok);
        el.classList.toggle('is-warn', !t.ok);
        var stat = el.querySelector('[data-node-stat]');
        if (stat && t.badge) { stat.textContent = t.badge; }
      }
    });
    Array.prototype.forEach.call(edgeEls, function (el) {
      var id = el.getAttribute('data-map-edge');
      el.classList.toggle('is-active', !!edgeSet[id]);
    });
  }

  function markChapterButtons(activeCh) {
    Array.prototype.forEach.call(chButtons, function (btn) {
      var n = Number(btn.getAttribute('data-demo-chapter'));
      btn.classList.toggle('is-active', n === activeCh);
      btn.classList.toggle('is-done', !!completed[n]);
    });
  }

  function appendSvgSafe(parent, svgMarkup) {
    if (!svgMarkup || !window.DOMParser) { return; }
    var doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
    var svg = doc.documentElement;
    if (svg && svg.nodeName.toLowerCase() === 'svg') {
      parent.appendChild(document.importNode(svg, true));
    }
  }

  function renderKbcMiniTable(parent, kbcResult) {
    if (!kbcResult || !Array.isArray(kbcResult.rows) || !kbcResult.rows.length) { return; }
    var tbl = document.createElement('table');
    tbl.className = 'demo-kbc-mini';
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Counterparty', 'Amount', 'Reference', 'Result'].forEach(function (h) {
      var th = document.createElement('th');
      th.textContent = h;
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = document.createElement('tbody');
    kbcResult.rows.forEach(function (row) {
      var tr = document.createElement('tr');
      var td1 = document.createElement('td');
      td1.textContent = row.counterparty || '—';
      var td2 = document.createElement('td');
      td2.className = 'mono';
      td2.textContent = row.amount_eur || '';
      var td3 = document.createElement('td');
      td3.className = 'mono';
      td3.textContent = row.ogm_normalized || row.reference || '—';
      var td4 = document.createElement('td');
      var pill = document.createElement('span');
      pill.className = 'demo-status-pill demo-status-' + (row.status || 'unmatched_no_ref');
      pill.textContent = (row.status || '').replace(/_/g, ' ');
      td4.appendChild(pill);
      tr.appendChild(td1);
      tr.appendChild(td2);
      tr.appendChild(td3);
      tr.appendChild(td4);
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    parent.appendChild(tbl);
  }

  function renderChapterData(data) {
    if (titleEl) { titleEl.textContent = data.title || 'Chapter complete'; }
    if (subEl) { subEl.textContent = data.subtitle || ''; }
    typeStory(data.frontend_story || '');
    if (msEl) { msEl.textContent = (data.duration_ms || 0) + ' ms'; }

    clearEl(mediaEl);
    if (data.qr_svg && data.qr_meta && mediaEl) {
      var qrCard = document.createElement('div');
      qrCard.className = 'demo-qr-card';
      var qrBox = document.createElement('div');
      qrBox.className = 'demo-qr-box';
      appendSvgSafe(qrBox, data.qr_svg);
      var meta = document.createElement('div');
      meta.className = 'demo-qr-meta';
      var p1 = document.createElement('p');
      var strong = document.createElement('strong');
      strong.textContent = 'Live Scannable Belgian EPC SEPA QR (' + data.qr_meta.invoice + ')';
      p1.appendChild(strong);
      var p2 = document.createElement('p');
      p2.textContent = data.qr_meta.rule + ' · ' + data.qr_meta.total;
      var p3 = document.createElement('p');
      p3.className = 'mono';
      p3.textContent = data.qr_meta.ogm + ' · BE68 5390 0754 7034';
      meta.appendChild(p1);
      meta.appendChild(p2);
      meta.appendChild(p3);
      qrCard.appendChild(qrBox);
      qrCard.appendChild(meta);
      mediaEl.appendChild(qrCard);
    }
    if (data.kbc_result && mediaEl) {
      renderKbcMiniTable(mediaEl, data.kbc_result);
    }

    clearEl(linksEl);
    if (Array.isArray(data.links) && linksEl) {
      data.links.forEach(function (lnk) {
        var a = document.createElement('a');
        a.className = 'btn btn-dark-ghost btn-sm';
        a.href = lnk.href;
        a.textContent = lnk.label + ' \u2192';
        if (lnk.external) {
          a.target = '_blank';
          a.rel = 'noopener';
        }
        linksEl.appendChild(a);
      });
    }

    clearEl(logEl);
    if (Array.isArray(data.backend_logs) && logEl) {
      data.backend_logs.forEach(function (line, i) {
        var li = document.createElement('li');
        li.textContent = '[' + String(i + 1).padStart(2, '0') + '] ' + line;
        logEl.appendChild(li);
      });
    }

    if (rawEl) {
      rawEl.textContent = JSON.stringify(data.payload || {}, null, 2);
    }

    highlightMap(data.active_nodes, data.active_edges, data.telemetry);
  }

  function postDemoApi(params) {
    var fd = new FormData();
    fd.append('csrf', csrf);
    Object.keys(params).forEach(function (k) { fd.append(k, String(params[k])); });
    return fetch('/admin/demo-api.php', {
      method: 'POST',
      credentials: 'same-origin',
      body: fd
    }).then(function (r) { return r.json(); });
  }

  function startCountdown(ms) {
    stopCountdown();
    totalDelayMs = ms;
    remainingMs = ms;
    if (!autoPlaying || paused) { return; }

    var updateLabel = function () {
      var secs = Math.max(0, Math.ceil(remainingMs / 1000));
      setCountdownText('Next chapter in ' + secs + 's');
      var basePct = ((currentChapter - 1) / TOTAL_CHAPTERS) * 100;
      var slicePct = (1 / TOTAL_CHAPTERS) * 100;
      var frac = totalDelayMs > 0 ? (1 - remainingMs / totalDelayMs) : 1;
      setProgress(basePct + slicePct * frac);
    };
    updateLabel();

    tickIv = window.setInterval(function () {
      if (!autoPlaying || paused) { return; }
      remainingMs -= 200;
      if (remainingMs <= 0) {
        stopCountdown();
        if (currentChapter < TOTAL_CHAPTERS) {
          runChapter(currentChapter + 1);
        }
      } else {
        updateLabel();
      }
    }, 200);
  }

  function scheduleNext() {
    stopCountdown();
    if (!autoPlaying || paused) { return; }
    if (currentChapter >= TOTAL_CHAPTERS) {
      autoPlaying = false;
      setProgress(100);
      setCountdownText('Completed (7/7)');
      setStatus('COMPLETE · Inspect live records or click Clean Demo Data', 'playing');
      updateControls();
      return;
    }
    var base = chapterBaseMs[currentChapter] || 8000;
    var delay = Math.round(base * speeds[speedIdx].mult);
    setStatus('PLAYING · Chapter ' + currentChapter + ' of ' + TOTAL_CHAPTERS, 'playing');
    startCountdown(delay);
  }

  function runChapter(ch) {
    if (busy) { return; }
    stopCountdown();
    busy = true;
    currentChapter = ch;
    markChapterButtons(ch);
    setProgress(((ch - 0.6) / TOTAL_CHAPTERS) * 100);
    setCountdownText('Running Ch ' + ch + '...');
    setStatus('RUNNING · Executing live Chapter ' + ch + ' / ' + TOTAL_CHAPTERS, 'busy');
    updateControls();

    postDemoApi({ action: 'chapter', chapter: ch }).then(function (data) {
      busy = false;
      if (!data || !data.ok) {
        setStatus((data && data.error) || 'Chapter failed', 'paused');
        setCountdownText('Error');
        autoPlaying = false;
        updateControls();
        return;
      }
      completed[ch] = true;
      markChapterButtons(ch);
      setProgress((ch / TOTAL_CHAPTERS) * 100);
      renderChapterData(data);
      if (autoPlaying) {
        scheduleNext();
      } else {
        setCountdownText('Chapter ' + ch + ' done');
        setStatus('READY · Chapter ' + ch + ' verified live (' + data.duration_ms + 'ms)', 'playing');
      }
      updateControls();
    }).catch(function () {
      busy = false;
      autoPlaying = false;
      setCountdownText('Offline');
      setStatus('Network error calling /admin/demo-api.php', 'paused');
      updateControls();
    });
  }

  if (startBtn) {
    startBtn.addEventListener('click', function () {
      activateTab('story');
      completed = {};
      autoPlaying = true;
      paused = false;
      runChapter(1);
    });
  }
  Array.prototype.forEach.call(pauseBtns, function (btn) {
    btn.addEventListener('click', function () {
      if (!autoPlaying) { return; }
      paused = !paused;
      if (paused) {
        stopCountdown();
        var secsLeft = Math.max(1, Math.ceil(remainingMs / 1000));
        setStatus('PAUSED · Chapter ' + currentChapter + ' held — click Resume', 'paused');
        setCountdownText('PAUSED (' + secsLeft + 's left)');
      } else {
        setStatus('PLAYING · Resuming Chapter ' + currentChapter, 'playing');
        startCountdown(Math.max(1200, remainingMs));
      }
      updateControls();
    });
  });
  Array.prototype.forEach.call(prevBtns, function (btn) {
    btn.addEventListener('click', function () {
      var prevCh = currentChapter <= 1 ? TOTAL_CHAPTERS : (currentChapter - 1);
      paused = false;
      runChapter(prevCh);
    });
  });
  Array.prototype.forEach.call(nextBtns, function (btn) {
    btn.addEventListener('click', function () {
      var nextCh = currentChapter >= TOTAL_CHAPTERS ? 1 : (currentChapter + 1);
      paused = false;
      runChapter(nextCh);
    });
  });
  if (speedBtn) {
    speedBtn.addEventListener('click', function () {
      speedIdx = (speedIdx + 1) % speeds.length;
      updateControls();
    });
  }
  if (cleanBtn) {
    cleanBtn.addEventListener('click', function () {
      if (busy) { return; }
      autoPlaying = false;
      paused = false;
      stopCountdown();
      setStatus('CLEANING · Removing synthetic @demo.test rows & emails...', 'busy');
      setCountdownText('Cleaning...');
      postDemoApi({ action: 'cleanup' }).then(function (data) {
        if (data && data.ok) {
          completed = {};
          currentChapter = 0;
          setProgress(0);
          markChapterButtons(0);
          setCountdownText('Clean');
          setStatus('READY · ' + (data.message || 'Demo rows cleaned'), 'playing');
        } else {
          setStatus((data && data.error) || 'Cleanup failed', 'paused');
        }
        updateControls();
      });
    });
  }

  Array.prototype.forEach.call(chButtons, function (btn) {
    btn.addEventListener('click', function () {
      autoPlaying = false;
      paused = false;
      runChapter(Number(btn.getAttribute('data-demo-chapter')));
    });
  });

  var nodeChapterMap = {
    browser: 1,
    pay_api: 2,
    n8n: 4,
    db: 3,
    mailpit: 1,
    mcp: 6,
    ai: 7
  };
  Array.prototype.forEach.call(nodeEls, function (el) {
    el.addEventListener('click', function () {
      var id = el.getAttribute('data-map-node');
      autoPlaying = false;
      paused = false;
      runChapter(nodeChapterMap[id] || 1);
    });
  });

  // 2. Live Interactive Belgian EPC SEPA QR & OGM Generator (Tab 2)
  var qrLab = document.querySelector('[data-qr-lab]');
  if (qrLab) {
    var qrInvIn = qrLab.querySelector('[data-qr-inv]');
    var qrAmtIn = qrLab.querySelector('[data-qr-amt]');
    var qrBtn = qrLab.querySelector('[data-qr-generate]');
    var qrOgmOut = qrLab.querySelector('[data-qr-ogm-out]');
    var qrPayOut = qrLab.querySelector('[data-qr-payload-out]');
    var qrSlot = qrLab.querySelector('[data-qr-svg-slot]');
    var qrCardInv = qrLab.querySelector('[data-qr-card-inv]');

    function updateLiveQr() {
      if (!qrBtn) { return; }
      qrBtn.disabled = true;
      postDemoApi({
        action: 'qr_preview',
        invoice_number: qrInvIn ? qrInvIn.value : '2026-0042',
        amount_eur: qrAmtIn ? qrAmtIn.value : '180.29'
      }).then(function (data) {
        if (!data || !data.ok) {
          if (qrOgmOut) { qrOgmOut.textContent = (data && data.error) || 'Invalid invoice format'; }
          return;
        }
        if (qrOgmOut) { qrOgmOut.textContent = data.ogm; }
        if (qrPayOut) { qrPayOut.textContent = data.epc_payload; }
        if (qrCardInv) { qrCardInv.textContent = data.invoice_number + ' \u00B7 ' + data.amount_eur; }
        if (qrSlot && data.qr_svg) {
          clearEl(qrSlot);
          appendSvgSafe(qrSlot, data.qr_svg);
        }
      }).finally(function () { qrBtn.disabled = false; });
    }
    if (qrBtn) { qrBtn.addEventListener('click', updateLiveQr); }
  }

  // 3. Standalone Interactive KBC Bank Statement CSV OGM Mod-97 Matcher (Tab 2)
  var kbcBox = document.querySelector('[data-kbc-matcher]');
  if (kbcBox) {
    var kbcSimBtn = kbcBox.querySelector('[data-kbc-simulate]');
    var kbcMatchBtn = kbcBox.querySelector('[data-kbc-run]');
    var kbcFileInput = kbcBox.querySelector('[data-kbc-file]');
    var kbcTextarea = kbcBox.querySelector('[data-kbc-csv]');
    var kbcOut = kbcBox.querySelector('[data-kbc-output]');

    function renderKbcFull(data) {
      if (!kbcOut) { return; }
      clearEl(kbcOut);
      if (!data || !data.ok || !data.result) {
        var errP = document.createElement('p');
        errP.className = 'notice notice-error';
        errP.textContent = (data && data.error) || 'Could not reconcile CSV.';
        kbcOut.appendChild(errP);
        return;
      }
      if (kbcTextarea && data.csv) {
        kbcTextarea.value = data.csv;
      }
      var s = data.result.summary || {};
      var strip = document.createElement('div');
      strip.className = 'profile-strip';
      [
        ['badge-ok', 'Matched: ' + (s.matched || 0)],
        ['badge-danger', 'Mod-97 Typos Caught: ' + (s.checksum_error || 0)],
        ['badge-warn', 'Amount Mismatch: ' + (s.amount_mismatch || 0)],
        ['badge-neutral', 'Unreferenced: ' + (s.unmatched_no_ref || 0)]
      ].forEach(function (pair) {
        var b = document.createElement('span');
        b.className = 'badge ' + pair[0];
        b.textContent = pair[1];
        strip.appendChild(b);
      });
      kbcOut.appendChild(strip);

      var wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      var tbl = document.createElement('table');
      tbl.className = 'data-table';
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Date', 'Counterparty', 'Amount', 'Reference', 'Status & Verification', 'Invoice'].forEach(function (h) {
        var th = document.createElement('th');
        th.textContent = h;
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      tbl.appendChild(thead);

      var tbody = document.createElement('tbody');
      (data.result.rows || []).forEach(function (r) {
        var tr = document.createElement('tr');
        [r.date || '—', r.counterparty || '—', r.amount_eur || '—', r.ogm_normalized || r.reference || '—'].forEach(function (txt, idx) {
          var td = document.createElement('td');
          if (idx >= 2) { td.className = 'mono'; }
          td.textContent = txt;
          tr.appendChild(td);
        });
        var tdSt = document.createElement('td');
        var badge = document.createElement('span');
        var bCls = r.status === 'matched' ? 'badge-ok' : (r.status === 'checksum_error' ? 'badge-danger' : (r.status === 'amount_mismatch' ? 'badge-warn' : 'badge-neutral'));
        badge.className = 'badge ' + bCls;
        badge.textContent = (r.status || '').replace(/_/g, ' ');
        var hint = document.createElement('div');
        hint.className = 'attention-hint';
        hint.textContent = r.detail || '';
        tdSt.appendChild(badge);
        tdSt.appendChild(hint);
        tr.appendChild(tdSt);

        var tdInv = document.createElement('td');
        if (r.invoice_number) {
          var a = document.createElement('a');
          a.className = 'btn btn-quiet btn-sm';
          a.href = '/admin/invoice.php?n=' + encodeURIComponent(r.invoice_number);
          a.textContent = r.invoice_number;
          tdInv.appendChild(a);
        } else {
          tdInv.textContent = '—';
        }
        tr.appendChild(tdInv);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      wrap.appendChild(tbl);
      kbcOut.appendChild(wrap);
    }

    if (kbcSimBtn) {
      kbcSimBtn.addEventListener('click', function () {
        kbcSimBtn.disabled = true;
        postDemoApi({ action: 'kbc_match', mode: 'sample' }).then(renderKbcFull)
          .finally(function () { kbcSimBtn.disabled = false; });
      });
    }
    if (kbcMatchBtn) {
      kbcMatchBtn.addEventListener('click', function () {
        kbcMatchBtn.disabled = true;
        postDemoApi({ action: 'kbc_match', mode: 'custom', csv_text: kbcTextarea ? kbcTextarea.value : '' }).then(renderKbcFull)
          .finally(function () { kbcMatchBtn.disabled = false; });
      });
    }
    if (kbcFileInput) {
      kbcFileInput.addEventListener('change', function () {
        var file = kbcFileInput.files && kbcFileInput.files[0];
        if (!file) { return; }
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || '');
          if (kbcTextarea) { kbcTextarea.value = text; }
          postDemoApi({ action: 'kbc_match', mode: 'custom', csv_text: text }).then(renderKbcFull);
        };
        reader.readAsText(file);
      });
    }
  }

  // Initial load / cross-page tour handoff
  var params = new URLSearchParams(window.location.search);
  var autoParam = params.get('autoplay');
  updateControls();
  if (autoParam === 'backend' || autoParam === 'finale') {
    activateTab('story');
    autoPlaying = true;
    paused = false;
    runChapter(4);
  } else if (autoParam === 'full') {
    activateTab('story');
    autoPlaying = true;
    paused = false;
    runChapter(1);
  } else {
    runChapter(1);
  }
})();
