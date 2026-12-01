// LoopCasts 5-Minute Cinema Automated Story Mode Tour (Admin dev-only, virtual cursor, typewriter HUD, strict CSP).
(function () {
  'use strict';

  var STORAGE_KEY = 'loopcasts_story_tour_v2';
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

  function startFullTour() {
    saveState({
      active: true,
      paused: false,
      speedIdx: 0,
      phase: 'home',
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
        pill.setAttribute('aria-label', 'Start 5-minute automated full-site presentation tour');
        pill.addEventListener('click', startFullTour);
        document.body.appendChild(pill);
      })
      .catch(function () { /* ignore */ });
  }

  if (!existingState || !existingState.active) { return; }

  var speeds = [
    { label: '1x (~5m)', mult: 1.0 },
    { label: '0.75x slow', mult: 1.35 },
    { label: '1.5x brisk', mult: 0.65 }
  ];

  // --- Virtual Presentation Cursor (strict CSP: positioned via CSS variables --cx / --cy) ---
  var cursorEl = document.createElement('div');
  cursorEl.className = 'tour-cursor no-print';
  cursorEl.setAttribute('aria-hidden', 'true');
  var ring = document.createElement('span');
  ring.className = 'tour-cursor-ring';
  cursorEl.appendChild(ring);
  if (window.DOMParser) {
    var curSvg = new DOMParser().parseFromString(
      '<svg viewBox="0 0 28 28" width="28" height="28" xmlns="http://www.w3.org/2000/svg">'
      + '<path d="M4 3 L4 22 L10 17 L15 25 L18 23.5 L13 15.5 L21 15 Z" fill="#111317" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>'
      + '</svg>',
      'image/svg+xml'
    ).documentElement;
    cursorEl.appendChild(document.importNode(curSvg, true));
  }
  document.body.appendChild(cursorEl);

  function moveCursorTo(el, andClick, afterFn) {
    if (!el || reduced) {
      if (andClick && el) { el.click(); }
      if (afterFn) { afterFn(); }
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(function () {
      var rect = el.getBoundingClientRect();
      var cx = Math.max(16, Math.min(window.innerWidth - 24, rect.left + rect.width * 0.5));
      var cy = Math.max(16, Math.min(window.innerHeight - 160, rect.top + rect.height * 0.5));
      cursorEl.style.setProperty('--cx', Math.round(cx) + 'px');
      cursorEl.style.setProperty('--cy', Math.round(cy) + 'px');
      window.setTimeout(function () {
        if (andClick) {
          cursorEl.classList.remove('is-clicking');
          void cursorEl.offsetWidth;
          cursorEl.classList.add('is-clicking');
          el.click();
        }
        if (afterFn) { window.setTimeout(afterFn, andClick ? 360 : 120); }
      }, 820);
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
  var exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'btn btn-dark-ghost btn-sm';
  exitBtn.textContent = 'Exit Tour';

  controls.appendChild(pauseBtn);
  controls.appendChild(nextBtn);
  controls.appendChild(speedBtn);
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
  stepTimerEl.textContent = 'Next in 6s';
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
    }, 17);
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
      var left = Math.max(1200, remainingMs);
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

  exitBtn.addEventListener('click', function () {
    stopTick();
    spotlight(null);
    clearState();
    hud.remove();
    cursorEl.remove();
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
      }, 42);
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
  // ACT 1 — PUBLIC STOREFRONT (/index.html)
  // ========================================================================================================
  if (isHome) {
    var coursesSec = document.getElementById('courses');
    var howSec = document.getElementById('how-it-works');
    var pricingSec = document.getElementById('pricing');

    setHud('Act 1/7 · Welcome to LoopCasts BV (Ghent)', 4,
      'Starting the 5-minute automated presentation at the minimalist storefront — clean typography, zero CDN bloat, and mobile-aware performance.',
      'Served by DDEV PHP 8.3 with strict CSP (script-src self; style-src self). Press Space or Pause anytime to discuss a screen.');
    schedule(function () {
      spotlight(coursesSec);
      var begBtn = document.querySelector('.pill-filter[data-level="beginner"]');
      moveCursorTo(begBtn, true, function () {
        setHud('Act 1/7 · Interactive Course Catalogue', 9,
          'Filtering the catalogue by Beginner courses — each Order button links directly to checkout with that exact course pre-selected.',
          '6 practical automation courses; Single Course buyers unlock only their purchased course and see smart upgrade prompts.');
        schedule(function () {
          var intBtn = document.querySelector('.pill-filter[data-level="intermediate"]');
          moveCursorTo(intBtn, true, function () {
            schedule(function () {
              var allBtn = document.querySelector('.pill-filter[data-level="all"]');
              moveCursorTo(allBtn, true, function () {
                spotlight(howSec);
                var s2 = document.querySelector('.step-tab[data-step="get"]');
                moveCursorTo(s2, true, function () {
                  setHud('Act 1/7 · How LoopCasts Runs Itself', 15,
                    'Walking through the 4-stage pipeline: Trigger -> Fetch-to-Confirm -> VAT & Invoice -> Atomic Delivery.',
                    'n8n never trusts browser redirects: webhooks send ONLY the payment ID, and n8n queries /pay/api.php with Bearer auth.');
                  schedule(function () {
                    var s3 = document.querySelector('.step-tab[data-step="decide"]');
                    moveCursorTo(s3, true, function () {
                      schedule(function () {
                        var s4 = document.querySelector('.step-tab[data-step="do"]');
                        moveCursorTo(s4, true, function () {
                          schedule(function () {
                            spotlight(pricingSec);
                            var yearlyBtn = document.querySelector('a[href="order.php?plan=yearly"]');
                            setHud('Act 1/7 · Choosing a Subscription Plan', 21,
                              'Inspecting all 4 plans (Monthly €15, Yearly €149, Team 5-seat €599, Single €39). Clicking Choose Yearly now...',
                              'Prices exclude VAT; Belgian private/business buyers pay 21%, while foreign EU B2B buyers with VAT ID pay 0% Reverse Charge.');
                            schedule(function () {
                              moveCursorTo(yearlyBtn, true, function () {
                                window.location.href = '/order.php?plan=yearly';
                              });
                            }, 5500);
                          }, 4200);
                        });
                      }, 4000);
                    });
                  }, 5200);
                });
              });
            }, 3400);
          });
        }, 4800);
      });
    }, 5500);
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
    setHud('Act 2/7 · Live VAT Calculator & B2B Order Form', 26,
      'Right now the dark summary shows € 180,29 (Yearly €149 + 21% Belgian VAT). Watch it recalculate live as we enter a Dutch B2B company...',
      'Before automation, 13% of EU B2B invoices had manual VAT mistakes. Now PHP compute_vat() + n8n verify every cent deterministically.');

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
                  setHud('Act 2/7 · 0% EU Reverse Charge Applied Live!', 33,
                    'Look at the dark summary: total flipped from € 180,29 to € 149,00 (VAT 0% Reverse Charge) automatically!',
                    'Submitting /order.php creates ONLY a Mollie-shaped payment row in `payments` (status=open) — NO order or invoice exists until payment succeeds.');
                  schedule(function () {
                    moveCursorTo(submitBtn, false, function () {
                      if (form) { form.submit(); }
                    });
                  }, 6800);
                });
              });
            });
          });
        });
      });
    }, 5200);
    return;
  }

  // ========================================================================================================
  // ACT 3 — HOSTED PAYMENT SIMULATOR (/pay/checkout.php)
  // ========================================================================================================
  if (path === '/pay/checkout.php') {
    var payIdInput = document.querySelector('input[name="id"]');
    var payId = payIdInput ? payIdInput.value : (new URLSearchParams(window.location.search).get('id') || '');
    var payBtn = document.querySelector('button[name="action"][value="pay"]');
    var tabCard = document.querySelector('.pay-method[data-pay-method="card"]');
    var tabPaypal = document.querySelector('.pay-method[data-pay-method="paypal"]');
    var tabSepa = document.querySelector('.pay-method[data-pay-method="sepa"]');

    if (payBtn) {
      setHud('Act 3/7 · Mollie-Compatible Hosted Checkout', 39,
        'Customers pick Bancontact, Card, PayPal, or SEPA Instant. Cycling through payment methods now...',
        'This simulator mirrors Mollie API v2 JSON exactly, so switching to live Mollie later requires swapping only the API URL and key.');
      schedule(function () {
        moveCursorTo(tabCard, true, function () {
          schedule(function () {
            moveCursorTo(tabPaypal, true, function () {
              schedule(function () {
                moveCursorTo(tabSepa, true, function () {
                  spotlight(document.querySelector('[data-pay-panel="sepa"]'));
                  setHud('Act 3/7 · Belgian SEPA & Mod-97 OGM Reference', 44,
                    'SEPA shows LoopCasts IBAN plus a structured Mod-97 OGM reference. Now clicking Pay to fire the live n8n webhook...',
                    'Clicking Pay updates payments.status="paid" and POSTs ONLY id=' + payId + ' to n8n (http://n8n:5678/webhook/payment).');
                  schedule(function () {
                    var st = loadState();
                    if (st) { st.paymentId = payId; saveState(st); }
                    moveCursorTo(payBtn, true, function () { /* form submits */ });
                  }, 5600);
                });
              }, 2600);
            });
          }, 2600);
        });
      }, 4500);
    } else {
      setHud('Act 3/7 · Payment Confirmed -> n8n Order Pipeline', 49,
        'Green checkmark! n8n received the ID-only webhook, verified € 149,00 via Bearer API, wrote MariaDB `orders` & `invoices`, and emailed Mailpit.',
        'Fetching the real generated invoice number from MariaDB so we can inspect both the Member Portal and the printable EPC QR invoice next...');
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
      }, 4600);
    }
    return;
  }

  // ========================================================================================================
  // ACT 4 — CONFIRMATION & FULL MEMBER PORTAL (/order-done.php -> /members/ -> /members/courses.php -> /members/profile.php)
  // ========================================================================================================
  if (path === '/order-done.php') {
    var donePid = new URLSearchParams(window.location.search).get('id') || (existingState.paymentId || '');
    setHud('Act 4/7 · Order Confirmation & Instant Access', 52,
      'Order confirmed in under 10 seconds (replacing 5-minute manual phpMyAdmin MD5 account creation). Opening Member Portal...',
      'n8n provisioned a bcrypt account + SHA-256 single-use password link and locked `email_claim_execution` so only 1 email went out.');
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
    }, 4800);
    return;
  }

  if (path === '/members/' || path === '/members/index.php') {
    spotlight(document.querySelector('main .card'));
    var coursesLink = document.querySelector('a[href="/members/courses.php"]');
    setHud('Act 4/7 · Member Portal Overview', 56,
      'Logged-in learners see their active subscription date, full order history, and printable VAT invoices anytime.',
      'Stored in MariaDB `members`, `orders`, and `invoices` with strict per-user email isolation (404 for anyone else\'s invoice). Next: Video Library!');
    schedule(function () {
      moveCursorTo(coursesLink, true, function () {
        window.location.href = '/members/courses.php';
      });
    }, 6200);
    return;
  }

  if (path === '/members/courses.php') {
    var player = document.querySelector('[data-demo-player]');
    var lesson2 = document.querySelectorAll('[data-lesson-btn]')[1];
    var speedBtnPl = document.querySelector('[data-player-speed]');
    var scrubPl = document.querySelector('[data-player-scrub]');
    var profileLink = document.querySelector('a[href="/members/profile.php"]');

    spotlight(player);
    setHud('Act 4/7 · Interactive Member Video Library', 61,
      'Learners watch courses in a YouTube-style player with red progress fill, lesson switcher, playback speed, and fullscreen.',
      'Single-course buyers only unlock their paid course and see one-click upgrade banners; active subscribers unlock all 6 courses.');
    schedule(function () {
      moveCursorTo(lesson2, true, function () {
        schedule(function () {
          moveCursorTo(speedBtnPl, true, function () {
            if (scrubPl) {
              scrubPl.value = '620';
              scrubPl.dispatchEvent(new Event('input', { bubbles: true }));
            }
            setHud('Act 4/7 · Next: Member Profile & GDPR Privacy', 65,
              'Switched to Lesson 02, sped up to 1.5x, and scrubbed the live red progress track. Now opening Profile & Privacy...',
              'Members control their own data export and cancellation requests without emailing staff manually.');
            schedule(function () {
              moveCursorTo(profileLink, true, function () {
                window.location.href = '/members/profile.php';
              });
            }, 5200);
          });
        }, 3800);
      });
    }, 5200);
    return;
  }

  if (path === '/members/profile.php') {
    var cards = document.querySelectorAll('main .card');
    spotlight(cards[1] || cards[0]);
    var adminLink = document.querySelector('a[href="/admin/"]');
    setHud('Act 4/7 · GDPR Export & Belgian 7-Year Accounting Law', 69,
      'Members can download a readable HTML or JSON copy of their personal data anytime, or submit a cancellation/deletion request.',
      'Why deletion routes to a human ticket instead of auto-DELETE: Belgian accounting law requires invoices to remain archived for 7 years! Now opening Admin...');
    schedule(function () {
      moveCursorTo(adminLink, true, function () {
        window.location.href = '/admin/';
      });
    }, 7000);
    return;
  }

  // ========================================================================================================
  // ACT 5 — ADMIN DASHBOARD, ORDERS & PRINTABLE INVOICE + EPC SEPA QR
  // ========================================================================================================
  if (path === '/admin/' || path === '/admin/index.php') {
    var kpiGrid = document.querySelector('.kpi-grid');
    var attnSec = document.getElementById('attention');
    spotlight(kpiGrid);
    setHud('Act 5/7 · Role-Based Admin Dashboard (5 Live KPIs)', 73,
      'Switching to the staff/admin perspective: 5 live KPIs (Active Members, Monthly Orders, Revenue, Open Tickets, Attention Needed).',
      'RBAC separates `member`, `staff` (read-only members, can review tickets), and `admin` (full control + audit log on every mutation).');
    schedule(function () {
      spotlight(attnSec);
      setHud('Act 5/7 · Actionable Needs Attention Queue', 77,
        'Failed checkouts and stuck orders surface here with one-click Inspect Checkout, Check Orders, and Admin Dismiss actions.',
        'Now opening the real sequential EU Reverse-Charge invoice we just generated to inspect its scannable Belgian EPC SEPA QR code!');
      schedule(function () {
        var st = loadState();
        if (st && st.invoiceNumber) {
          window.location.href = '/admin/invoice.php?n=' + encodeURIComponent(st.invoiceNumber);
        } else {
          window.location.href = '/admin/invoices.php';
        }
      }, 6000);
    }, 5800);
    return;
  }

  if (path === '/admin/invoice.php') {
    var epcPanel = document.querySelector('.invoice-epc-panel');
    var kanbanTab = document.querySelector('a[href="/admin/kanban.php"]');
    spotlight(epcPanel || document.querySelector('.invoice'));
    setHud('Act 5/7 · Gap-Free Invoice & Live Belgian EPC SEPA QR', 82,
      'Real sequential invoice created by MariaDB `create_invoice()` (`FOR UPDATE` row lock) — complete with 0% Reverse Charge, Mod-97 +++OGM+++, and a phone-scannable EPC SEPA QR.',
      'Generated 100% offline in pure PHP (ISO 18004 EC-M SVG) so banking apps pre-fill IBAN, exact EUR total, and OGM cleanly. Next: AI Support Kanban!');
    schedule(function () {
      moveCursorTo(kanbanTab, true, function () {
        window.location.href = '/admin/kanban.php';
      });
    }, 8200);
    return;
  }

  // ========================================================================================================
  // ACT 6 — AI SUPPORT KANBAN, GUARDRAILS, TICKET REVIEW & LIVE FINANCE AI
  // ========================================================================================================
  if (path === '/admin/kanban.php') {
    var stKb = loadState() || existingState;
    if (stKb.kanbanStage === 'seed') {
      spotlight(document.querySelector('.profile-strip'));
      setHud('Act 6/7 · Support Kanban & 3 Isolated Hermes AI Profiles', 86,
        'Instead of one omnipotent chatbot, LoopCasts runs 3 isolated profiles (`triage`, `writer`, `finance`) with zero memory and zero shell tools.',
        'Right now we are seeding & triaging 2 live tickets: (1) a Dutch invoice question and (2) a phishing + prompt-injection attack...');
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
      }, 5400);
      return;
    }

    if (stKb.kanbanStage === 'review') {
      var board = document.querySelector('[data-kanban-board]');
      spotlight(board);
      setHud('Act 6/7 · Live AI Triage & Prompt-Injection Override', 89,
        'Look at the board: the Dutch invoice ticket moved into AI Drafted, while the phishing + prompt-injection attack was forced into Needs Human (scam_or_spam, draft wiped!).',
        'Deterministic guardrails in validate-triage.js & PHP always beat LLM hallucination. Opening the drafted ticket to show human-only approval...');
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
      }, 7200);
      return;
    }

    // kanbanStage === 'finance'
    var finBox = document.getElementById('finance-ai');
    var finBtn = document.querySelector('[data-finance-submit]');
    spotlight(finBox);
    setHud('Act 6/7 · Live Zero-PII Finance AI (Read-Only MCP)', 94,
      'Back on Kanban: gliding to Ask Finance AI and running a real live AJAX query (notice zero page reload!).',
      'Calls ONLY get_revenue_summary + get_queue_stats over /api/mcp.php — zero customer names or emails ever leave the server.');
    schedule(function () {
      moveCursorTo(finBtn, true, function () {
        schedule(function () {
          setHud('Act 7/7 · Finale in Live Demo Studio', 98,
            'Finance AI answered inline! Now entering the Live Demo Studio for the final proof: Double-Webhook Idempotency, Friday KBC Bank CSV Matcher, and MCP -32601 refusal!',
            'All real created records remain inspectable until you click Clean Demo Data.');
          schedule(function () {
            clearState();
            window.location.href = '/admin/dev.php?autoplay=finale#demo-studio';
          }, 5600);
        }, 5600);
      });
    }, 4500);
    return;
  }

  if (path === '/admin/ticket.php') {
    var sendBtn = document.querySelector('button[name="action"][value="approve_send"]');
    var backKb = document.querySelector('a[href="/admin/kanban.php"]');
    spotlight(sendBtn ? sendBtn.closest('.card') : document.querySelector('main .card'));
    setHud('Act 6/7 · Human-in-the-Loop Ticket Approval', 91,
      'Staff inspect the AI draft, member subscription context, and quick templates — then click Approve & send email (we do NOT auto-click send!).',
      'Core safety invariant: neither AI nor Kanban drag-and-drop can ever send an outbound email without a human click. Returning to Kanban for Finance AI...');
    schedule(function () {
      moveCursorTo(backKb, true, function () {
        window.location.href = '/admin/kanban.php#finance-ai';
      });
    }, 7800);
    return;
  }

  // Fallback for any other page if user clicks away mid-tour
  setHud('Story Mode Active', 90,
    'Currently viewing ' + path + '. Click Next to jump to the Live Demo Studio finale, or Exit Tour anytime.',
    'All demo records remain inspectable until you click Clean Demo Data.');
  pendingNext = function () {
    clearState();
    window.location.href = '/admin/dev.php?autoplay=finale#demo-studio';
  };
})();
