// LoopCasts Minimalist Manual Live Demo Studio, 3-Tab Controller, & Live EPC QR / KBC Lab (strict CSP).
(function () {
  'use strict';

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
  var prevBtn = studio.querySelector('[data-demo-prev]');
  var nextBtn = studio.querySelector('[data-demo-next]');
  var cleanBtn = studio.querySelector('[data-demo-clean]');
  var stepCounterEl = studio.querySelector('[data-demo-step-counter]');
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
  var currentChapter = 1;
  var busy = false;
  var completed = {};
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var panes = studio.querySelectorAll('.demo-pane');
  var typeRaf = 0;
  var fullStoryText = '';

  function finishTypingNow() {
    if (typeRaf) {
      window.cancelAnimationFrame(typeRaf);
      typeRaf = 0;
    }
    if (storyEl && fullStoryText) {
      storyEl.textContent = fullStoryText;
    }
  }

  function typeStorySmooth(text) {
    if (typeRaf) {
      window.cancelAnimationFrame(typeRaf);
      typeRaf = 0;
    }
    if (!storyEl) { return; }
    fullStoryText = String(text || '');
    if (reduced || !fullStoryText.length) {
      storyEl.textContent = fullStoryText;
      return;
    }
    clearEl(storyEl);
    var textNode = document.createTextNode('');
    var caret = document.createElement('span');
    caret.className = 'demo-type-cursor';
    caret.setAttribute('aria-hidden', 'true');
    storyEl.appendChild(textNode);
    storyEl.appendChild(caret);

    var startTs = window.performance ? window.performance.now() : Date.now();
    var charsPerSec = 78;
    var step = function (now) {
      var ts = typeof now === 'number' ? now : Date.now();
      var count = Math.min(fullStoryText.length, Math.floor(((ts - startTs) / 1000) * charsPerSec));
      textNode.nodeValue = fullStoryText.slice(0, count);
      if (count < fullStoryText.length) {
        typeRaf = window.requestAnimationFrame(step);
      } else {
        typeRaf = 0;
        caret.classList.add('is-done');
      }
    };
    typeRaf = window.requestAnimationFrame(step);
  }

  if (storyEl) {
    storyEl.addEventListener('click', finishTypingNow);
  }

  function pulsePanes() {
    if (reduced || !panes.length) { return; }
    Array.prototype.forEach.call(panes, function (p) { p.classList.remove('is-updating'); });
    window.requestAnimationFrame(function () {
      Array.prototype.forEach.call(panes, function (p) { p.classList.add('is-updating'); });
    });
  }

  function clearEl(el) {
    if (!el) { return; }
    while (el.firstChild) { el.removeChild(el.firstChild); }
  }

  function setStatus(text, state) {
    if (!statusBadge) { return; }
    statusBadge.textContent = text;
    statusBadge.classList.remove('is-playing', 'is-paused', 'is-busy');
    if (state === 'ok') { statusBadge.classList.add('is-playing'); }
    else if (state === 'err') { statusBadge.classList.add('is-paused'); }
    else if (state === 'busy') { statusBadge.classList.add('is-busy'); }
  }

  function updateControls() {
    if (prevBtn) { prevBtn.disabled = busy; }
    if (nextBtn) { nextBtn.disabled = busy; }
    if (cleanBtn) { cleanBtn.disabled = busy; }
    if (stepCounterEl) {
      stepCounterEl.textContent = currentChapter > 0
        ? ('Step ' + currentChapter + ' of ' + TOTAL_CHAPTERS)
        : 'Cleaned';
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
      btn.setAttribute('aria-selected', n === activeCh ? 'true' : 'false');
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
    pulsePanes();
    if (titleEl) { titleEl.textContent = data.title || 'Step complete'; }
    if (subEl) { subEl.textContent = data.subtitle || ''; }
    typeStorySmooth(data.frontend_story || '');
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
      strong.textContent = 'Belgian EPC SEPA QR (' + data.qr_meta.invoice + ')';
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

  function runChapter(ch) {
    if (busy) { return; }
    busy = true;
    currentChapter = ch;
    markChapterButtons(ch);
    setStatus('Running step ' + ch + '...', 'busy');
    updateControls();

    postDemoApi({ action: 'chapter', chapter: ch }).then(function (data) {
      busy = false;
      if (!data || !data.ok) {
        setStatus((data && data.error) || 'Step failed', 'err');
        updateControls();
        return;
      }
      completed[ch] = true;
      markChapterButtons(ch);
      renderChapterData(data);
      setStatus('Step ' + ch + '/' + TOTAL_CHAPTERS + ' · ' + data.duration_ms + 'ms', 'ok');
      updateControls();
    }).catch(function () {
      busy = false;
      setStatus('Network error', 'err');
      updateControls();
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', function () {
      var prevCh = currentChapter <= 1 ? TOTAL_CHAPTERS : (currentChapter - 1);
      runChapter(prevCh);
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', function () {
      var nextCh = currentChapter >= TOTAL_CHAPTERS ? 1 : (currentChapter + 1);
      runChapter(nextCh);
    });
  }
  if (cleanBtn) {
    cleanBtn.addEventListener('click', function () {
      if (busy) { return; }
      busy = true;
      setStatus('Cleaning...', 'busy');
      updateControls();
      postDemoApi({ action: 'cleanup' }).then(function (data) {
        busy = false;
        if (data && data.ok) {
          completed = {};
          currentChapter = 0;
          markChapterButtons(0);
          setStatus('Cleaned', 'ok');
        } else {
          setStatus((data && data.error) || 'Cleanup failed', 'err');
        }
        updateControls();
      }).catch(function () {
        busy = false;
        setStatus('Cleanup error', 'err');
        updateControls();
      });
    });
  }

  Array.prototype.forEach.call(chButtons, function (btn) {
    btn.addEventListener('click', function () {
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
          a.href = '/admin/invoice.php?n=' + encodeURIComponent(r.invoice_number) + '&from=dev_kbc';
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

  // Load step 1 live on page open (manual stepping thereafter)
  updateControls();
  runChapter(1);
})();
