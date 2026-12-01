// LoopCasts Full Video-Style Automated Story Mode Tour (Admin dev-only, hands-free virtual cursor driving sparkles, strict CSP).
(function () {
  'use strict';

  var STORAGE_KEY = 'loopcasts_story_tour_v3';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function loadState() {
    try {
      var raw = window.sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveState(st) {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    } catch (e) { /* ignore */ }
  }

  function clearState() {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* ignore */ }
  }

  function emitTourPointer(x, y, active, lock) {
    window.dispatchEvent(new CustomEvent('loopcasts:tour-pointer', {
      detail: { x: x, y: y, active: !!active, lock: !!lock }
    }));
  }

  function startFullTour() {
    var origin = (window.location.pathname || '/admin/dev.php') + (window.location.search || '') + (window.location.hash || '');
    saveState({
      active: true,
      paused: false,
      speedIdx: 0,
      originUrl: origin,
      paymentId: '',
      invoiceNumber: '',
      nlTicketId: 0,
      attackTicketId: 0,
      kanbanStage: 'seed'
    });
    window.location.href = '/index.html';
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-start-full-tour]') : null;
    if (!btn) { return; }
    ev.preventDefault();
    startFullTour();
  });

  var path = window.location.pathname || '/';
  var isHome = path === '/' || path === '/index.html';
  var existingState = loadState();

  if (isHome && (!existingState || !existingState.active) && window.fetch) {
    fetch('/members/me.php', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (me) {
        if (!me || !me.logged_in || !me.admin) { return; }
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'btn btn-sm story-home-pill';
        pill.textContent = '\u25B6 Start 5-Min Story Mode';
        pill.setAttribute('aria-label', 'Start automated full-site presentation tour');
        pill.addEventListener('click', startFullTour);
        document.body.appendChild(pill);
      })
      .catch(function () { /* ignore */ });
  }

  if (!existingState || !existingState.active) { return; }

  // Lock sparkles away from physical mouse immediately while Story Mode owns the screen
  emitTourPointer(window.innerWidth * 0.5, window.innerHeight * 0.45, false, true);

  var speeds = [
    { label: '1x pace', mult: 1.0 },
    { label: '0.75x slow', mult: 1.35 },
    { label: '1.5x brisk', mult: 0.65 }
  ];

  // --- Virtual Presentation Cursor (strict CSP via CSS custom properties --cx / --cy) ---
  var curPos = { x: Math.round(window.innerWidth * 0.5), y: Math.round(window.innerHeight * 0.42) };
  var cursorEl = document.createElement('div');
  cursorEl.className = 'tour-cursor no-print';
  cursorEl.setAttribute('aria-hidden', 'true');
  cursorEl.style.setProperty('--cx', curPos.x + 'px');
  cursorEl.style.setProperty('--cy', curPos.y + 'px');
  var ring = document.createElement('span');
  ring.className = 'tour-cursor-ring';
  cursorEl.appendChild(ring);
  if (window.DOMParser) {
    var curSvg = new DOMParser().parseFromString(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">'
      + '<path d="M4 3 L4 22 L10 17 L15 25 L18 23.5 L13 15.5 L21 15 Z" fill="#111317" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>'
      + '</svg>',
      'image/svg+xml'
    ).documentElement;
    cursorEl.appendChild(document.importNode(curSvg, true));
  }
  document.body.appendChild(cursorEl);

  var sweepRaf = 0;
  function stopSweep() {
    if (sweepRaf) { window.cancelAnimationFrame(sweepRaf); sweepRaf = 0; }
  }

  function setCursorInstant(x, y, driveSparkles) {
    curPos.x = Math.round(x);
    curPos.y = Math.round(y);
    cursorEl.style.setProperty('--cx', curPos.x + 'px');
    cursorEl.style.setProperty('--cy', curPos.y + 'px');
    if (driveSparkles) {
      emitTourPointer(curPos.x, curPos.y, true, true);
    }
  }

  // Smoothly sweep the virtual cursor along a series of viewport fractions [fx, fy] so sparkles visibly follow it
  function sweepSparkles(waypoints, totalMs, done) {
    stopSweep();
    if (reduced || !waypoints.length) {
      if (done) { done(); }
      return;
    }
    var startTs = window.performance ? window.performance.now() : Date.now();
    var segCount = Math.max(1, waypoints.length - 1);
    var step = function (ts) {
      var st = loadState();
      if (!st || !st.active) { stopSweep(); return; }
      if (st.paused) {
        startTs += 16;
        sweepRaf = window.requestAnimationFrame(step);
        return;
      }
      var now = typeof ts === 'number' ? ts : Date.now();
      var u = Math.min(1, (now - startTs) / totalMs);
      var scaled = u * segCount;
      var i = Math.min(segCount - 1, Math.floor(scaled));
      var localU = scaled - i;
      var ease = localU < 0.5 ? 2 * localU * localU : 1 - Math.pow(-2 * localU + 2, 2) / 2;
      var p0 = waypoints[i];
      var p1 = waypoints[i + 1];
      var x = (p0[0] + (p1[0] - p0[0]) * ease) * window.innerWidth;
      var y = (p0[1] + (p1[1] - p0[1]) * ease) * window.innerHeight;
      setCursorInstant(x, y, true);
      if (u < 1) {
        sweepRaf = window.requestAnimationFrame(step);
      } else {
        sweepRaf = 0;
        if (done) { done(); }
      }
    };
    sweepRaf = window.requestAnimationFrame(step);
  }

  function moveCursorTo(el, andClick, afterFn) {
    stopSweep();
    if (!el || reduced) {
      if (andClick && el) { el.click(); }
      if (afterFn) { afterFn(); }
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(function () {
      var rect = el.getBoundingClientRect();
      var cx = Math.max(18, Math.min(window.innerWidth - 28, rect.left + rect.width * 0.5));
      var cy = Math.max(72, Math.min(window.innerHeight - 175, rect.top + rect.height * 0.5));
      setCursorInstant(cx, cy, true);
      window.setTimeout(function () {
        if (andClick) {
          cursorEl.classList.remove('is-clicking');
          void cursorEl.offsetWidth;
          cursorEl.classList.add('is-clicking');
          el.click();
        }
        if (afterFn) { window.setTimeout(afterFn, andClick ? 360 : 120); }
      }, 780);
    }, 320);
  }

  // --- Floating Dark Cinema Story HUD ---
  var hud = document.createElement('aside');
  hud.className = 'story-hud no-print';
  hud.setAttribute('aria-live', 'polite');

  var topRow = document.createElement('div');
  topRow.className = 'story-hud-top';
  var headLeft = document.createElement('div');
  headLeft.className = 'story-hud-head-left';
  var statePill = document.createElement('span');
  statePill.className = 'demo-state-pill is-playing';
  statePill.textContent = 'PLAYING';
  var titleEl = document.createElement('h2');
  titleEl.className = 'story-hud-title';
  titleEl.textContent = 'LoopCasts Automated Story Mode';
  headLeft.appendChild(statePill);
  headLeft.appendChild(titleEl);

  var controls = document.createElement('div');
  controls.className = 'actions';
  var pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'btn btn-dark-ghost btn-sm';
  var nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-white btn-sm';
  nextBtn.textContent = 'Next \u2192';
  var speedBtn = document.createElement('button');
  speedBtn.type = 'button';
  speedBtn.className = 'btn btn-dark-ghost btn-sm';
  var fsBtn = document.createElement('button');
  fsBtn.type = 'button';
  fsBtn.className = 'btn btn-dark-ghost btn-sm';
  fsBtn.textContent = '\u26F6 Fullscreen (F11)';
  fsBtn.title = 'Toggle fullscreen (tip: press F11 to keep browser fullscreen across page changes)';
  var exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'btn btn-dark-ghost btn-sm';
  exitBtn.textContent = 'Exit & Return';

  controls.appendChild(pauseBtn);
  controls.appendChild(nextBtn);
  controls.appendChild(speedBtn);
  controls.appendChild(fsBtn);
  controls.appendChild(exitBtn);
  topRow.appendChild(headLeft);
  topRow.appendChild(controls);

  var timerRow = document.createElement('div');
  timerRow.className = 'story-hud-timer-row';
  var progWrap = document.createElement('div');
  progWrap.className = 'story-hud-progress';
  var progFill = document.createElement('span');
  progFill.className = 'story-hud-fill';
  progWrap.appendChild(progFill);
  var stepTimerEl = document.createElement('span');
  stepTimerEl.className = 'story-hud-step-timer mono';
  stepTimerEl.textContent = 'Next in 5s';
  timerRow.appendChild(progWrap);
  timerRow.appendChild(stepTimerEl);

  var grid = document.createElement('div');
  grid.className = 'story-hud-grid';
  var colFront = document.createElement('div');
  colFront.className = 'story-hud-col';
  var lblFront = document.createElement('strong');
  lblFront.textContent = 'What You See (Frontend)';
  var txtFront = document.createElement('p');
  colFront.appendChild(lblFront);
  colFront.appendChild(txtFront);

  var colBack = document.createElement('div');
  colBack.className = 'story-hud-col is-back';
  var lblBack = document.createElement('strong');
  lblBack.textContent = 'Where Data Goes & Why (Backend)';
  var txtBack = document.createElement('p');
  colBack.appendChild(lblBack);
  colBack.appendChild(txtBack);

  grid.appendChild(colFront);
  grid.appendChild(colBack);

  hud.appendChild(topRow);
  hud.appendChild(timerRow);
  hud.appendChild(grid);
  document.body.appendChild(hud);

  var activeSpotlight = null;
  function spotlight(el) {
    if (activeSpotlight) {
      activeSpotlight.classList.remove('tour-spotlight');
      activeSpotlight = null;
    }
    if (el) {
      activeSpotlight = el;
      el.classList.add('tour-spotlight');
    }
  }

  var frontTypeIv = 0;
  var backTypeIv = 0;
  function typeNode(el, text, slot) {
    if (slot === 'f' && frontTypeIv) { window.clearInterval(frontTypeIv); frontTypeIv = 0; }
    if (slot === 'b' && backTypeIv) { window.clearInterval(backTypeIv); backTypeIv = 0; }
    var full = String(text || '');
    if (reduced || !full.length) {
      el.textContent = full;
      return;
    }
    el.textContent = '';
    var idx = 0;
    var iv = window.setInterval(function () {
      idx += 2;
      if (idx >= full.length) {
        el.textContent = full;
        window.clearInterval(iv);
        if (slot === 'f') { frontTypeIv = 0; } else { backTypeIv = 0; }
      } else {
        el.textContent = full.slice(0, idx);
      }
    }, 16);
    if (slot === 'f') { frontTypeIv = iv; } else { backTypeIv = iv; }
  }

  function setHud(title, pct, frontMsg, backMsg) {
    titleEl.textContent = title;
    progFill.style.setProperty('--tour-progress', pct + '%');
    typeNode(txtFront, frontMsg, 'f');
    typeNode(txtBack, backMsg, 'b');
  }

  var tickIv = 0;
  var remainingMs = 0;
  var pendingNext = null;

  function syncHudState() {
    var st = loadState() || existingState;
    var isPaused = !!(st && st.paused);
    var sIdx = (st && typeof st.speedIdx === 'number' && speeds[st.speedIdx]) ? st.speedIdx : 0;
    hud.classList.toggle('is-paused', isPaused);
    statePill.textContent = isPaused ? 'PAUSED' : 'PLAYING';
    statePill.classList.toggle('is-paused', isPaused);
    statePill.classList.toggle('is-playing', !isPaused);
    pauseBtn.textContent = isPaused ? '\u25B6 Resume' : '\u23F8 Pause';
    pauseBtn.classList.toggle('demo-btn-resume', isPaused);
    speedBtn.textContent = speeds[sIdx].label;
    if (isPaused) {
      stepTimerEl.textContent = 'PAUSED (' + Math.max(1, Math.ceil(remainingMs / 1000)) + 's left)';
    }
  }

  function stopTick() {
    if (tickIv) { window.clearInterval(tickIv); tickIv = 0; }
  }

  function schedule(fn, baseMs) {
    pendingNext = fn;
    stopTick();
    var st = loadState();
    if (!st || !st.active) { return; }
    var mult = speeds[st.speedIdx || 0] ? speeds[st.speedIdx || 0].mult : 1.0;
    remainingMs = Math.round(baseMs * mult);
    syncHudState();
    if (st.paused) { return; }

    stepTimerEl.textContent = 'Next in ' + Math.max(1, Math.ceil(remainingMs / 1000)) + 's';
    tickIv = window.setInterval(function () {
      var cur = loadState();
      if (!cur || !cur.active || cur.paused) { return; }
      remainingMs -= 200;
      if (remainingMs <= 0) {
        stopTick();
        stepTimerEl.textContent = 'Moving...';
        var runFn = pendingNext;
        pendingNext = null;
        if (runFn) { runFn(); }
      } else {
        stepTimerEl.textContent = 'Next in ' + Math.max(1, Math.ceil(remainingMs / 1000)) + 's';
      }
    }, 200);
  }

  function togglePause() {
    var st = loadState();
    if (!st || !st.active) { return; }
    st.paused = !st.paused;
    saveState(st);
    if (st.paused) {
      stopTick();
      syncHudState();
    } else if (pendingNext) {
      var left = Math.max(1000, remainingMs);
      schedule(pendingNext, left / (speeds[st.speedIdx || 0] ? speeds[st.speedIdx || 0].mult : 1.0));
    } else {
      syncHudState();
    }
  }

  pauseBtn.addEventListener('click', togglePause);
  document.addEventListener('keydown', function (ev) {
    if (ev.code === 'Space' && (!ev.target || !/INPUT|TEXTAREA|SELECT|BUTTON/.test(ev.target.tagName))) {
      ev.preventDefault();
      togglePause();
    }
  });

  nextBtn.addEventListener('click', function () {
    stopTick();
    stopSweep();
    if (pendingNext) {
      var fn = pendingNext;
      pendingNext = null;
      fn();
    }
  });

  speedBtn.addEventListener('click', function () {
    var st = loadState();
    if (!st) { return; }
    st.speedIdx = ((st.speedIdx || 0) + 1) % speeds.length;
    saveState(st);
    syncHudState();
  });

  fsBtn.addEventListener('click', function () {
    var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      if (document.exitFullscreen) { document.exitFullscreen(); }
      else if (document.webkitExitFullscreen) { document.webkitExitFullscreen(); }
    } else {
      var root = document.documentElement;
      if (root.requestFullscreen) { root.requestFullscreen().catch(function () {}); }
      else if (root.webkitRequestFullscreen) { root.webkitRequestFullscreen(); }
    }
  });

  exitBtn.addEventListener('click', function () {
    var st = loadState() || existingState;
    var backTo = (st && st.originUrl && st.originUrl.indexOf('/') === 0) ? st.originUrl : '/admin/dev.php';
    stopTick();
    stopSweep();
    emitTourPointer(0, 0, false, false);
    window.dispatchEvent(new CustomEvent('loopcasts:player-fullscreen', { detail: { enabled: false } }));
    spotlight(null);
    clearState();
    hud.remove();
    cursorEl.remove();
    var currentFull = (window.location.pathname || '/') + (window.location.search || '') + (window.location.hash || '');
    if (currentFull !== backTo) {
      window.location.href = backTo;
    }
  });

  function typeInto(input, text, done) {
    if (!input) { done(); return; }
    moveCursorTo(input, false, function () {
      input.focus();
      input.value = '';
      var i = 0;
      var iv = window.setInterval(function () {
        i += 1;
        input.value = text.slice(0, i);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (i >= text.length) {
          window.clearInterval(iv);
          input.dispatchEvent(new Event('change', { bubbles: true }));
          done();
        }
      }, 36);
    });
  }

  function callDemoApi(params) {
    return fetch('/members/me.php', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (me) {
        var fd = new FormData();
        fd.append('csrf', (me && me.csrf) || '');
        Object.keys(params).forEach(function (k) { fd.append(k, String(params[k])); });
        return fetch('/admin/demo-api.php', { method: 'POST', credentials: 'same-origin', body: fd });
      })
      .then(function (r) { return r.json(); });
  }

  syncHudState();

  // ========================================================================================================
  // ACT 1 — COMPLETE HOMEPAGE (/index.html — ALL 6 SLIDES WITH VIRTUAL CURSOR SPARKLE SWEEPS!)
  // ========================================================================================================
  if (isHome) {
    var heroSec = document.querySelector('.slide-hero');
    var coursesSec = document.getElementById('courses');
    var howSec = document.getElementById('how-it-works');
    var pricingSec = document.getElementById('pricing');
    var aboutSec = document.getElementById('about');
    var ctaSec = document.getElementById('cta');

    if (heroSec) { heroSec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    setHud('Act 1/7 · Storefront Hero & Live Sparkles', 3,
      'Hands-free presentation: watch the virtual cursor glide across the hero while the colorful sparkles follow it automatically (your real mouse is ignored).',
      'Served on DDEV PHP 8.3 with strict CSP. Tip: press F11 for full browser cinema mode, or Space anytime to pause.');

    // Sweep cursor smoothly across hero so sparkles visibly follow
    sweepSparkles([[0.22, 0.45], [0.48, 0.30], [0.76, 0.48], [0.35, 0.62], [0.64, 0.36]], 4200, function () {
      schedule(function () {
        // Slide 2: Course Catalogue (Beginner -> Intermediate -> All -> Live Search)
        spotlight(coursesSec);
        var begBtn = document.querySelector('.pill-filter[data-level="beginner"]');
        moveCursorTo(begBtn, true, function () {
          setHud('Act 1/7 · Interactive Course Catalogue', 8,
            'Filtering courses by Beginner, Intermediate, All levels, and live keyword search — every Order button pre-fills that exact course.',
            'Pure client-side filtering with zero layout jank; mobile/weak devices automatically reduce or disable sparkle canvases.');
          schedule(function () {
            var intBtn = document.querySelector('.pill-filter[data-level="intermediate"]');
            moveCursorTo(intBtn, true, function () {
              schedule(function () {
                var allBtn = document.querySelector('.pill-filter[data-level="all"]');
                moveCursorTo(allBtn, true, function () {
                  var searchIn = document.getElementById('course-search');
                  typeInto(searchIn, 'n8n', function () {
                    schedule(function () {
                      if (searchIn) {
                        searchIn.value = '';
                        searchIn.dispatchEvent(new Event('input', { bubbles: true }));
                      }
                      // Slide 3: How LoopCasts Runs Itself (clicking Next button step-by-step like the video!)
                      spotlight(howSec);
                      setHud('Act 1/7 · How LoopCasts Runs Itself', 13,
                        'Walking through all 4 automation steps inside the dark stage: Trigger -> Fetch-to-Confirm -> VAT & Invoice -> Atomic Delivery.',
                        'ID-only webhooks + Bearer fetch-to-confirm guarantee nobody can spoof a payment redirect or duplicate an invoice.');
                      var nextGet = document.querySelector('[data-step-next="get"]');
                      schedule(function () {
                        moveCursorTo(nextGet, true, function () {
                          schedule(function () {
                            var nextDecide = document.querySelector('[data-step-next="decide"]');
                            moveCursorTo(nextDecide, true, function () {
                              schedule(function () {
                                var nextDo = document.querySelector('[data-step-next="do"]');
                                moveCursorTo(nextDo, true, function () {
                                  schedule(function () {
                                    // Slide 4: Pick a Plan
                                    spotlight(pricingSec);
                                    setHud('Act 1/7 · Transparent Pricing Plans', 18,
                                      'Monthly (€15), Yearly (€149, saves €31), Team 5-seat (€599), and Single Course (€39 lifetime) — all prices excl. VAT.',
                                      'EU businesses outside Belgium with a valid VAT number automatically get 0% Reverse Charge at checkout.');
                                    var planCards = document.querySelectorAll('#pricing .plan');
                                    moveCursorTo(planCards[1] || pricingSec, false, function () {
                                      schedule(function () {
                                        // Slide 5: About LoopCasts, Ghent Team & FAQ Accordion
                                        spotlight(aboutSec);
                                        var faqs = document.querySelectorAll('#about details summary');
                                        setHud('Act 1/7 · Built by 5 People in Ghent + FAQ', 22,
                                          'Meet the 5-person Ghent team and expand the FAQ accordion answering VAT reverse-charge, instant access, and GDPR.',
                                          'Every architectural choice is sized for a 5-person team: DDEV + plain PHP 8.3 + MariaDB + n8n + isolated Hermes AI.');
                                        moveCursorTo(faqs[0], true, function () {
                                          schedule(function () {
                                            moveCursorTo(faqs[1], true, function () {
                                              schedule(function () {
                                                // Slide 6: Dark CTA Banner + Dark Sparkles Sweep + Looping Wordmark Footer!
                                                spotlight(ctaSec);
                                                if (ctaSec) { ctaSec.scrollIntoView({ behavior: 'smooth', block: 'end' }); }
                                                setHud('Act 1/7 · Dark CTA Banner & Looping Footer', 26,
                                                  'Final homepage slide: sweeping virtual cursor across the dark sparkles above the looping LoopCasts wordmark, then clicking Start with Yearly...',
                                                  'Navigating to /order.php?plan=yearly to run a live EU B2B Reverse-Charge checkout end-to-end.');
                                                window.setTimeout(function () {
                                                  sweepSparkles([[0.22, 0.35], [0.55, 0.28], [0.78, 0.42], [0.46, 0.38]], 3200, function () {
                                                    var ctaYearly = document.querySelector('#cta a[href="order.php?plan=yearly"]');
                                                    schedule(function () {
                                                      moveCursorTo(ctaYearly, true, function () {
                                                        window.location.href = '/order.php?plan=yearly';
                                                      });
                                                    }, 1800);
                                                  });
                                                }, 700);
                                              }, 3200);
                                            });
                                          }, 2600);
                                        });
                                      }, 3800);
                                    });
                                  }, 3600);
                                });
                              }, 3200);
                            });
                          }, 3200);
                        });
                      }, 2800);
                    }, 1800);
                  });
                });
              }, 2200);
            });
          }, 2400);
        });
      }, 1200);
    });
    return;
  }

  // ========================================================================================================
  // ACT 2 — SMART ORDER & LIVE EU REVERSE-CHARGE VAT (/order.php)
  // ========================================================================================================
  if (path === '/order.php') {
    var form = document.querySelector('form[action="order.php"]');
    var nameIn = document.getElementById('name');
    var emailIn = document.getElementById('email');
    var compChk = document.getElementById('is_company');
    var compIn = document.getElementById('company');
    var vatIn = document.getElementById('vat');
    var ctryIn = document.getElementById('country');
    var summaryBox = document.querySelector('.dark-summary');
    var submitBtn = form ? form.querySelector('button[type="submit"]') : null;
    var demoEmail = 'demo.tour.' + Math.floor(1000 + Math.random() * 9000) + '@demo.test';

    spotlight(summaryBox || form);
    setHud('Act 2/7 · Live VAT Calculator & B2B Order Form', 31,
      'Currently € 180,29 (Yearly €149 + 21% Belgian VAT). Watch the live dark summary recalculate automatically as we enter a Dutch B2B company...',
      'Before automation, 13% of EU B2B invoices had VAT mistakes. PHP compute_vat() + n8n now verify every cent deterministically.');

    schedule(function () {
      typeInto(nameIn, 'Pieter Bakker', function () {
        typeInto(emailIn, demoEmail, function () {
          moveCursorTo(compChk, true, function () {
            if (compChk && !compChk.checked) {
              compChk.checked = true;
              compChk.dispatchEvent(new Event('change', { bubbles: true }));
            }
            typeInto(compIn, 'Bakker Automatisering BV', function () {
              moveCursorTo(ctryIn, false, function () {
                if (ctryIn) {
                  ctryIn.value = 'NL';
                  ctryIn.dispatchEvent(new Event('change', { bubbles: true }));
                }
                typeInto(vatIn, 'NL123456789B01', function () {
                  spotlight(summaryBox);
                  setHud('Act 2/7 · 0% EU Reverse Charge Applied Live!', 36,
                    'Total switched instantly from € 180,29 to € 149,00 (0% EU Reverse Charge)! Clicking Continue to payment...',
                    'POST /order.php inserts ONLY a Mollie-shaped payment row (`status=open`) — zero order or invoice exists until payment confirms.');
                  schedule(function () {
                    moveCursorTo(submitBtn, false, function () {
                      if (form) { form.submit(); }
                    });
                  }, 5200);
                });
              });
            });
          });
        });
      });
    }, 3600);
    return;
  }

  // ========================================================================================================
  // ACT 3 — HOSTED PAYMENT SIMULATOR + REAL BELGIAN EPC SEPA QR (/pay/checkout.php)
  // ========================================================================================================
  if (path === '/pay/checkout.php') {
    var payIdInput = document.querySelector('input[name="id"]');
    var payId = payIdInput ? payIdInput.value : (new URLSearchParams(window.location.search).get('id') || '');
    var payBtn = document.querySelector('button[name="action"][value="pay"]');
    var tabCard = document.querySelector('.pay-method[data-pay-method="card"]');
    var tabPaypal = document.querySelector('.pay-method[data-pay-method="paypal"]');
    var tabSepa = document.querySelector('.pay-method[data-pay-method="sepa"]');

    if (payBtn) {
      setHud('Act 3/7 · Mollie-Compatible Hosted Checkout', 41,
        'Cycling payment options: Bancontact -> Card -> PayPal -> SEPA Instant with a real phone-scannable Belgian EPC SEPA QR code!',
        'Mirrors Mollie API v2 JSON exactly; swapping to production Mollie later takes changing only the API URL and key.');
      schedule(function () {
        moveCursorTo(tabCard, true, function () {
          schedule(function () {
            moveCursorTo(tabPaypal, true, function () {
              schedule(function () {
                moveCursorTo(tabSepa, true, function () {
                  var sepaPanel = document.querySelector('[data-pay-panel="sepa"]');
                  spotlight(sepaPanel);
                  setHud('Act 3/7 · Real Belgian EPC SEPA QR (BE68 5390 0754 7034)', 46,
                    'Scanning this live ISO 18004 QR with KBC/Belfius/ING/Payconiq pre-fills IBAN BE68 5390 0754 7034, exact EUR total, and the Mod-97 OGM reference!',
                    'Now clicking Pay to mark payments.status="paid" and fire an ID-only POST webhook to n8n.');
                  schedule(function () {
                    var st = loadState();
                    if (st) { st.paymentId = payId; saveState(st); }
                    moveCursorTo(payBtn, true, function () { /* form submits */ });
                  }, 5800);
                });
              }, 2200);
            });
          }, 2200);
        });
      }, 3400);
    } else {
      setHud('Act 3/7 · Payment Confirmed -> n8n Pipeline Triggered', 50,
        'Green checkmark! n8n received the ID-only webhook, verified € 149,00 via Bearer API, wrote MariaDB `orders` & `invoices`, and emailed Mailpit.',
        'Capturing the generated invoice number from MariaDB before walking through the Member Portal & Video Library...');
      var stNow = loadState();
      var pidToCheck = (stNow && stNow.paymentId) || payId;
      schedule(function () {
        callDemoApi({ action: 'latest_demo_invoice', payment_id: pidToCheck })
          .then(function (res) {
            if (res && res.ok && res.record && res.record.invoice_number) {
              var st2 = loadState();
              if (st2) { st2.invoiceNumber = res.record.invoice_number; saveState(st2); }
            }
            window.location.href = '/members/';
          })
          .catch(function () { window.location.href = '/members/'; });
      }, 4200);
    }
    return;
  }

  // ========================================================================================================
  // ACT 4 — MEMBER PORTAL, VIDEO FULLSCREEN & GDPR (/order-done.php -> /members/ -> /members/courses.php -> /members/profile.php)
  // ========================================================================================================
  if (path === '/order-done.php') {
    var donePid = new URLSearchParams(window.location.search).get('id') || (existingState.paymentId || '');
    setHud('Act 4/7 · Instant Order Confirmation', 53,
      'Customer access provisioned in under 10 seconds (replacing 5-minute manual phpMyAdmin MD5 setup). Opening Member Portal...',
      'n8n created a bcrypt account, SHA-256 single-use password link, and claimed `email_claim_execution` for 1x delivery.');
    schedule(function () {
      callDemoApi({ action: 'latest_demo_invoice', payment_id: donePid })
        .then(function (res) {
          if (res && res.ok && res.record && res.record.invoice_number) {
            var st2 = loadState();
            if (st2) { st2.invoiceNumber = res.record.invoice_number; saveState(st2); }
          }
          window.location.href = '/members/';
        })
        .catch(function () { window.location.href = '/members/'; });
    }, 3800);
    return;
  }

  if (path === '/members/' || path === '/members/index.php') {
    spotlight(document.querySelector('main .card'));
    var coursesLink = document.querySelector('a[href="/members/courses.php"]');
    setHud('Act 4/7 · Member Portal Overview', 57,
      'Learners view their active subscription expiry, order history, and printable VAT invoices with EPC SEPA QR codes anytime.',
      'Strict per-user email scoping ensures a member trying another invoice number always gets HTTP 404. Opening Video Library...');
    schedule(function () {
      moveCursorTo(coursesLink, true, function () {
        window.location.href = '/members/courses.php';
      });
    }, 4800);
    return;
  }

  if (path === '/members/courses.php') {
    var player = document.querySelector('[data-demo-player]');
    var lesson2 = document.querySelectorAll('[data-lesson-btn]')[1];
    var speedBtnPl = document.querySelector('[data-player-speed]');
    var scrubPl = document.querySelector('[data-player-scrub]');
    var profileLink = document.querySelector('a[href="/members/profile.php"]');

    spotlight(player);
    setHud('Act 4/7 · Interactive Video Library & Auto Fullscreen', 62,
      'Switching to Lesson 02, changing speed to 1.5x, scrubbing the red YouTube progress bar, and expanding into smooth viewport fullscreen!',
      'Single-course buyers unlock only their purchased course and see smart upgrade cards; subscribers unlock all 6 courses.');
    schedule(function () {
      moveCursorTo(lesson2, true, function () {
        schedule(function () {
          moveCursorTo(speedBtnPl, true, function () {
            if (scrubPl) {
              scrubPl.value = '580';
              scrubPl.dispatchEvent(new Event('input', { bubbles: true }));
            }
            schedule(function () {
              // Automatically enter smooth full-viewport player fullscreen!
              window.dispatchEvent(new CustomEvent('loopcasts:player-fullscreen', { detail: { enabled: true } }));
              setHud('Act 4/7 · Fullscreen Demo Player Active', 65,
                'Expanded the demo video player edge-to-edge automatically! Exiting fullscreen smoothly and opening Profile & GDPR next...',
                'All player controls and animations run under strict CSP with zero external video trackers.');
              schedule(function () {
                window.dispatchEvent(new CustomEvent('loopcasts:player-fullscreen', { detail: { enabled: false } }));
                moveCursorTo(profileLink, true, function () {
                  window.location.href = '/members/profile.php';
                });
              }, 4200);
            }, 2200);
          });
        }, 2800);
      });
    }, 3800);
    return;
  }

  if (path === '/members/profile.php') {
    var cards = document.querySelectorAll('main .card');
    spotlight(cards[1] || cards[0]);
    var contactLink = document.querySelector('a[href="/contact.php"]');
    setHud('Act 4/7 · GDPR Export & 7-Year Belgian Accounting Law', 69,
      'Members download a readable HTML or JSON export of all personal data anytime, or request subscription cancellation / account deletion.',
      'Deletion requests create a human-reviewed ticket because Belgian accounting law mandates keeping invoices intact for 7 years. Next: Public Support Form!');
    schedule(function () {
      moveCursorTo(contactLink, true, function () {
        window.location.href = '/contact.php';
      });
    }, 5600);
    return;
  }

  // ========================================================================================================
  // ACT 5 — PUBLIC SUPPORT CONTACT FORM (/contact.php)
  // ========================================================================================================
  if (path === '/contact.php') {
    spotlight(document.querySelector('main .card'));
    var adminLink = document.querySelector('a[href="/admin/"]');
    setHud('Act 5/7 · Public Multilingual Support Form', 73,
      'Visitors and learners send Dutch, English, or French messages here — CSRF-protected and rate-limited against spam floods.',
      'Each submission inserts into MariaDB `tickets` and wakes n8n `support-triage.json` via webhook (with a 2-minute sweep safety net). Opening Admin Panel...');
    schedule(function () {
      moveCursorTo(adminLink, true, function () {
        window.location.href = '/admin/';
      });
    }, 5000);
    return;
  }

  // ========================================================================================================
  // ACT 6 — ADMIN DASHBOARD, PRINTABLE EPC QR INVOICE, REVENUE & AI KANBAN
  // ========================================================================================================
  if (path === '/admin/' || path === '/admin/index.php') {
    var kpiGrid = document.querySelector('.kpi-grid');
    var attnSec = document.getElementById('attention');
    spotlight(kpiGrid);
    setHud('Act 6/7 · Role-Based Admin Dashboard (5 Live KPIs)', 77,
      'Admin perspective: live Active Members, Monthly Orders, Revenue, Open Tickets, and Attention Needed KPIs.',
      'RBAC enforces strict boundaries: `staff` has read-only members + ticket review; only `admin` can extend/revoke access or use Demo Lab.');
    schedule(function () {
      spotlight(attnSec);
      setHud('Act 6/7 · Actionable Needs Attention Queue', 80,
        'Failed checkouts and stuck orders appear here with clickable Inspect Checkout, Check Orders, and Admin Dismiss actions.',
        'Next: opening the exact EU Reverse-Charge invoice created during Act 3 to inspect its scannable Belgian EPC SEPA QR!');
      schedule(function () {
        var st = loadState();
        if (st && st.invoiceNumber) {
          window.location.href = '/admin/invoice.php?n=' + encodeURIComponent(st.invoiceNumber);
        } else {
          window.location.href = '/admin/invoices.php';
        }
      }, 4800);
    }, 4600);
    return;
  }

  if (path === '/admin/invoice.php') {
    var epcPanel = document.querySelector('.invoice-epc-panel');
    var revTab = document.querySelector('a[href="/admin/revenue.php"]');
    spotlight(epcPanel || document.querySelector('.invoice'));
    setHud('Act 6/7 · Gap-Free Invoice & Live EPC SEPA QR', 84,
      'Sequential invoice from MariaDB `create_invoice()` (`FOR UPDATE` row lock) with 0% EU Reverse Charge, Mod-97 OGM, and phone-scannable EPC SEPA QR to BE68 5390 0754 7034!',
      'Pure offline ISO 18004 SVG prints crisply to A4 PDF. Next: checking Monthly Revenue & CSV export...');
    schedule(function () {
      moveCursorTo(revTab, true, function () {
        window.location.href = '/admin/revenue.php';
      });
    }, 6400);
    return;
  }

  if (path === '/admin/revenue.php') {
    spotlight(document.querySelector('main .card'));
    var kanbanTab = document.querySelector('a[href="/admin/kanban.php"]');
    setHud('Act 6/7 · Monthly Revenue & Accountant CSV Export', 87,
      'Tracks Belgian 21% vs EU Reverse-Charge invoice totals month-by-month with one-click CSV export for LoopCasts\' accountant.',
      'Every CSV download writes an audit entry to `audit_log`. Now opening Support Kanban & isolated Hermes AI profiles!');
    schedule(function () {
      moveCursorTo(kanbanTab, true, function () {
        window.location.href = '/admin/kanban.php';
      });
    }, 4800);
    return;
  }

  if (path === '/admin/kanban.php') {
    var stKb = loadState() || existingState;
    if (stKb.kanbanStage === 'seed') {
      spotlight(document.querySelector('.profile-strip'));
      setHud('Act 6/7 · Support Kanban & 3 Isolated Hermes Profiles', 90,
        'Three isolated profiles (`triage`, `writer`, `finance`) with memory=false and cli=[]. Seeding & triaging a live NL invoice ticket + phishing/prompt-injection attack...',
        'Deterministic guardrails override the LLM on phishing & prompt injection — forcing scam_or_spam and clearing draft_reply!');
      schedule(function () {
        callDemoApi({ action: 'kanban_seed_triage' })
          .then(function (res) {
            var stNext = loadState();
            if (stNext) {
              stNext.nlTicketId = (res && res.nl_ticket_id) || 0;
              stNext.attackTicketId = (res && res.attack_ticket_id) || 0;
              stNext.kanbanStage = 'review';
              saveState(stNext);
            }
            window.location.reload();
          })
          .catch(function () { window.location.href = '/admin/dev.php?autoplay=finale#demo-studio'; });
      }, 4600);
      return;
    }

    if (stKb.kanbanStage === 'review') {
      spotlight(document.querySelector('[data-kanban-board]'));
      setHud('Act 6/7 · Live AI Triage & Guardrail Separation', 92,
        'Dutch invoice ticket landed in AI Drafted, while the phishing + prompt-injection attack was quarantined in Needs Human (`scam_or_spam`, draft wiped!).',
        'Opening the drafted ticket to show human-in-the-loop approval — AI can NEVER send outbound emails automatically.');
      schedule(function () {
        var stNext = loadState();
        if (stNext) { stNext.kanbanStage = 'finance'; saveState(stNext); }
        if (stKb.nlTicketId) {
          var link = document.querySelector('a[href="/admin/ticket.php?id=' + stKb.nlTicketId + '&from=kanban"]');
          moveCursorTo(link, true, function () {
            window.location.href = '/admin/ticket.php?id=' + stKb.nlTicketId + '&from=kanban';
          });
        } else {
          window.location.href = '/admin/dev.php?autoplay=finale#demo-studio';
        }
      }, 5800);
      return;
    }

    // kanbanStage === 'finance'
    var finBox = document.getElementById('finance-ai');
    var finBtn = document.querySelector('[data-finance-submit]');
    spotlight(finBox);
    setHud('Act 6/7 · Live Zero-PII Finance AI (Read-Only MCP)', 95,
      'Running live Finance AI right here via AJAX (zero page refresh!) to summarize monthly revenue and open tickets.',
      'Calls ONLY `get_revenue_summary` + `get_queue_stats` over /api/mcp.php — zero customer names or emails ever sent to the model.');
    schedule(function () {
      moveCursorTo(finBtn, true, function () {
        schedule(function () {
          setHud('Act 7/7 · Finale in Live Demo Studio', 98,
            'Finance AI answered inline! Entering Live Demo Studio for the grand finale: Double-Webhook Idempotency, Friday KBC Bank CSV Mod-97 Matcher & MCP -32601 Refusal!',
            'All created records remain inspectable across Admin until you click Clean Demo Data.');
          schedule(function () {
            emitTourPointer(0, 0, false, false);
            clearState();
            window.location.href = '/admin/dev.php?autoplay=finale#demo-studio';
          }, 4800);
        }, 4800);
      });
    }, 3600);
    return;
  }

  if (path === '/admin/ticket.php') {
    var sendBtn = document.querySelector('button[name="action"][value="approve_send"]');
    var backKb = document.querySelector('a[href="/admin/kanban.php"]');
    spotlight(sendBtn ? sendBtn.closest('.card') : document.querySelector('main .card'));
    setHud('Act 6/7 · Human-in-the-Loop Ticket Approval', 93,
      'Staff inspect the AI draft, member context, and quick templates — then click Approve & send email (Story Mode deliberately never auto-sends!).',
      'Hard architectural invariant: neither AI nor Kanban drag-and-drop can ever send customer email without human approval. Returning to Kanban...');
    schedule(function () {
      moveCursorTo(backKb, true, function () {
        window.location.href = '/admin/kanban.php#finance-ai';
      });
    }, 6200);
    return;
  }

  // Fallback on any other page while tour is active
  setHud('Story Mode Active', 90,
    'Currently viewing ' + path + '. Click Next to jump to the Live Demo Studio finale, or Exit & Return anytime.',
    'All demo records remain inspectable until you click Clean Demo Data.');
  pendingNext = function () {
    emitTourPointer(0, 0, false, false);
    clearState();
    window.location.href = '/admin/dev.php?autoplay=finale#demo-studio';
  };
})();
