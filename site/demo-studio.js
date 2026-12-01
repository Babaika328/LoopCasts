// LoopCasts Dark-Editorial Live Demo Studio, Architecture Telemetry Map & KBC CSV Matcher (strict CSP).
(function () {
  'use strict';

  var studio = document.querySelector('[data-demo-studio]');
  if (!studio || !window.fetch) { return; }

  var csrf = studio.getAttribute('data-csrf') || '';
  var startBtn = studio.querySelector('[data-demo-play]');
  var pauseBtn = studio.querySelector('[data-demo-pause]');
  var nextBtn = studio.querySelector('[data-demo-next]');
  var speedBtn = studio.querySelector('[data-demo-speed]');
  var cleanBtn = studio.querySelector('[data-demo-clean]');
  var progressFill = studio.querySelector('[data-demo-progress]');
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
  var autoTimer = 0;
  var speeds = [
    { label: '1x pace', delay: 4800 },
    { label: '1.5x fast', delay: 2800 },
    { label: '0.75x slow', delay: 7200 }
  ];
  var speedIdx = 0;
  var completed = {};

  function clearEl(el) {
    if (!el) { return; }
    while (el.firstChild) { el.removeChild(el.firstChild); }
  }

  function setStatus(text, isBusy) {
    if (!statusBadge) { return; }
    statusBadge.textContent = text;
    statusBadge.classList.toggle('badge-warn', !!isBusy);
    statusBadge.classList.toggle('badge-ok', !isBusy);
  }

  function setProgress(pct) {
    if (!progressFill) { return; }
    var c = Math.max(0, Math.min(100, pct));
    progressFill.style.setProperty('--demo-progress', c.toFixed(0) + '%');
  }

  function updateControls() {
    if (pauseBtn) {
      pauseBtn.disabled = !autoPlaying;
      pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    }
    if (nextBtn) {
      nextBtn.disabled = busy;
    }
    if (startBtn) {
      startBtn.disabled = busy;
      startBtn.textContent = autoPlaying ? 'Restart 7-Chapter Story' : 'Start 7-Chapter Story Mode';
    }
    if (speedBtn) {
      speedBtn.textContent = speeds[speedIdx].label;
    }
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
    if (storyEl) { storyEl.textContent = data.frontend_story || ''; }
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

  function scheduleNext() {
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = 0; }
    if (!autoPlaying || paused) { return; }
    if (currentChapter >= TOTAL_CHAPTERS) {
      autoPlaying = false;
      setStatus('All 7 chapters complete — inspect live records or clean data', false);
      updateControls();
      return;
    }
    setStatus('Auto-advancing to Chapter ' + (currentChapter + 1) + '...', false);
    autoTimer = window.setTimeout(function () {
      if (autoPlaying && !paused) {
        runChapter(currentChapter + 1);
      }
    }, speeds[speedIdx].delay);
  }

  function runChapter(ch) {
    if (busy) { return; }
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = 0; }
    busy = true;
    currentChapter = ch;
    markChapterButtons(ch);
    setProgress(((ch - 0.4) / TOTAL_CHAPTERS) * 100);
    setStatus('Executing live Chapter ' + ch + ' / ' + TOTAL_CHAPTERS + '...', true);
    updateControls();

    postDemoApi({ action: 'chapter', chapter: ch }).then(function (data) {
      busy = false;
      if (!data || !data.ok) {
        setStatus((data && data.error) || 'Chapter failed', true);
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
        setStatus('Chapter ' + ch + ' verified live (' + data.duration_ms + 'ms)', false);
      }
      updateControls();
    }).catch(function () {
      busy = false;
      autoPlaying = false;
      setStatus('Network error calling /admin/demo-api.php', true);
      updateControls();
    });
  }

  if (startBtn) {
    startBtn.addEventListener('click', function () {
      completed = {};
      autoPlaying = true;
      paused = false;
      runChapter(1);
    });
  }
  if (pauseBtn) {
    pauseBtn.addEventListener('click', function () {
      if (!autoPlaying) { return; }
      paused = !paused;
      if (paused) {
        if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = 0; }
        setStatus('Story Mode paused on Chapter ' + currentChapter, false);
      } else {
        scheduleNext();
      }
      updateControls();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', function () {
      var nextCh = currentChapter >= TOTAL_CHAPTERS ? 1 : (currentChapter + 1);
      paused = false;
      runChapter(nextCh);
    });
  }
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
      if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = 0; }
      setStatus('Cleaning @demo.test & @scam.invalid rows...', true);
      postDemoApi({ action: 'cleanup' }).then(function (data) {
        if (data && data.ok) {
          completed = {};
          currentChapter = 0;
          setProgress(0);
          markChapterButtons(0);
          setStatus(data.message || 'Demo rows cleaned', false);
        } else {
          setStatus((data && data.error) || 'Cleanup failed', true);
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
      var targetCh = nodeChapterMap[id] || 1;
      autoPlaying = false;
      paused = false;
      runChapter(targetCh);
    });
  });

  // Standalone Interactive KBC Bank Statement CSV OGM Mod-97 Matcher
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
        var cells = [r.date || '—', r.counterparty || '—', r.amount_eur || '—', r.ogm_normalized || r.reference || '—'];
        cells.forEach(function (txt, idx) {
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
        postDemoApi({ action: 'kbc_match', mode: 'sample' }).then(function (data) {
          renderKbcFull(data);
        }).finally(function () { kbcSimBtn.disabled = false; });
      });
    }
    if (kbcMatchBtn) {
      kbcMatchBtn.addEventListener('click', function () {
        kbcMatchBtn.disabled = true;
        postDemoApi({ action: 'kbc_match', mode: 'custom', csv_text: kbcTextarea ? kbcTextarea.value : '' }).then(function (data) {
          renderKbcFull(data);
        }).finally(function () { kbcMatchBtn.disabled = false; });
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

  // Initial check for Cross-Page Frontend Story Tour handoff (?autoplay=backend or ?autoplay=full)
  var params = new URLSearchParams(window.location.search);
  var autoParam = params.get('autoplay');
  updateControls();
  if (autoParam === 'backend') {
    autoPlaying = true;
    paused = false;
    runChapter(4);
  } else if (autoParam === 'full') {
    autoPlaying = true;
    paused = false;
    runChapter(1);
  } else {
    // Run lightweight Chapter 1 telemetry probe once on page load so the Architecture Map comes alive immediately
    runChapter(1);
  }
})();
