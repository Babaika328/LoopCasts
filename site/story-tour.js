// LoopCasts Cross-Page Automated Story Mode Tour (Admin dev-only, strict CSP, zero inline styles).
(function () {
  'use strict';

  var STORAGE_KEY = 'loopcasts_story_tour_v1';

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
      step: 'home',
      paymentId: '',
      invoiceNumber: ''
    });
    window.location.href = '/index.html';
  }

  // Attach to any [data-start-full-tour] button on admin pages
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-start-full-tour]') : null;
    if (!btn) { return; }
    ev.preventDefault();
    startFullTour();
  });

  // On the public homepage, if logged in as dev admin (and tour isn't running), offer a sleek Story Mode launcher pill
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
        pill.textContent = '\u25B6 Launch Story Mode';
        pill.setAttribute('aria-label', 'Launch automated full-site presentation tour');
        pill.addEventListener('click', startFullTour);
        document.body.appendChild(pill);
      })
      .catch(function () { /* ignore */ });
  }

  if (!existingState || !existingState.active) { return; }

  // Build floating dark Story Mode HUD
  var hud = document.createElement('aside');
  hud.className = 'story-hud no-print';
  hud.setAttribute('aria-live', 'polite');

  var topRow = document.createElement('div');
  topRow.className = 'story-hud-top';
  var titleEl = document.createElement('h2');
  titleEl.className = 'story-hud-title';
  titleEl.textContent = 'LoopCasts Automated Story Mode';

  var controls = document.createElement('div');
  controls.className = 'actions';
  var pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'btn btn-dark-ghost btn-sm';
  pauseBtn.textContent = existingState.paused ? 'Resume' : 'Pause';

  var nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-white btn-sm';
  nextBtn.textContent = 'Next \u2192';

  var exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'btn btn-dark-ghost btn-sm';
  exitBtn.textContent = 'Exit Tour';

  controls.appendChild(pauseBtn);
  controls.appendChild(nextBtn);
  controls.appendChild(exitBtn);
  topRow.appendChild(titleEl);
  topRow.appendChild(controls);

  var progWrap = document.createElement('div');
  progWrap.className = 'story-hud-progress';
  var progFill = document.createElement('span');
  progFill.className = 'story-hud-fill';
  progWrap.appendChild(progFill);

  var grid = document.createElement('div');
  grid.className = 'story-hud-grid';
  var colFront = document.createElement('div');
  colFront.className = 'story-hud-col';
  var lblFront = document.createElement('strong');
  lblFront.textContent = 'Frontend (Customer / Staff)';
  var txtFront = document.createElement('p');
  colFront.appendChild(lblFront);
  colFront.appendChild(txtFront);

  var colBack = document.createElement('div');
  colBack.className = 'story-hud-col is-back';
  var lblBack = document.createElement('strong');
  lblBack.textContent = 'Backend (Automation / Security)';
  var txtBack = document.createElement('p');
  colBack.appendChild(lblBack);
  colBack.appendChild(txtBack);

  grid.appendChild(colFront);
  grid.appendChild(colBack);

  hud.appendChild(topRow);
  hud.appendChild(progWrap);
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
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function setHud(title, pct, frontMsg, backMsg) {
    titleEl.textContent = title;
    progFill.style.setProperty('--tour-progress', pct + '%');
    txtFront.textContent = frontMsg;
    txtBack.textContent = backMsg;
  }

  var stepTimer = 0;
  var pendingNext = null;

  function schedule(fn, ms) {
    pendingNext = fn;
    if (stepTimer) { window.clearTimeout(stepTimer); stepTimer = 0; }
    var st = loadState();
    if (!st || !st.active || st.paused) { return; }
    stepTimer = window.setTimeout(function () {
      stepTimer = 0;
      var cur = loadState();
      if (cur && cur.active && !cur.paused) { fn(); }
    }, ms);
  }

  pauseBtn.addEventListener('click', function () {
    var st = loadState();
    if (!st) { return; }
    st.paused = !st.paused;
    saveState(st);
    pauseBtn.textContent = st.paused ? 'Resume' : 'Pause';
    if (st.paused) {
      if (stepTimer) { window.clearTimeout(stepTimer); stepTimer = 0; }
    } else if (pendingNext) {
      schedule(pendingNext, 900);
    }
  });

  nextBtn.addEventListener('click', function () {
    if (stepTimer) { window.clearTimeout(stepTimer); stepTimer = 0; }
    if (pendingNext) {
      var fn = pendingNext;
      pendingNext = null;
      fn();
    }
  });

  exitBtn.addEventListener('click', function () {
    if (stepTimer) { window.clearTimeout(stepTimer); stepTimer = 0; }
    spotlight(null);
    clearState();
    hud.remove();
  });

  function typeInto(input, text, done) {
    if (!input) { done(); return; }
    input.focus();
    input.value = '';
    var i = 0;
    var iv = window.setInterval(function () {
      i += 2;
      input.value = text.slice(0, i);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (i >= text.length) {
        window.clearInterval(iv);
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        done();
      }
    }, 35);
  }

  // --- Page-by-page autonomous tour script ---

  if (isHome) {
    var coursesSec = document.getElementById('courses');
    var howSec = document.getElementById('how-it-works');
    var pricingSec = document.getElementById('pricing');

    setHud('Story Mode 1/7 · Public Storefront', 10,
      'Starting at the minimalist LoopCasts storefront — responsive layout, course catalogue, and interactive workflow showcase.',
      'Strict CSP headers (script-src self; style-src self), zero third-party CDNs, and GPU-optimized sparkles.');
    schedule(function () {
      spotlight(coursesSec);
      var begBtn = document.querySelector('.pill-filter[data-level="beginner"]');
      if (begBtn) { begBtn.click(); }
      setHud('Story Mode 1/7 · Filterable Catalogue', 18,
        'Filtering live courses by Beginner level — every "Order" button pre-fills that exact course.',
        'Pure client-side DOM filtering with zero layout jank; weak mobile devices automatically throttle effects.');
      schedule(function () {
        var allBtn = document.querySelector('.pill-filter[data-level="all"]');
        if (allBtn) { allBtn.click(); }
        spotlight(howSec);
        var step2 = document.querySelector('.step-tab[data-step="get"]');
        if (step2) { step2.click(); }
        setHud('Story Mode 1/7 · How LoopCasts Runs Itself', 25,
          'Walking through the 4-step automation architecture: Trigger -> Fetch-to-Confirm -> VAT & Invoice -> Atomic Delivery.',
          'n8n never trusts browser redirects — every payment is verified server-to-server via Bearer token.');
        schedule(function () {
          spotlight(pricingSec);
          setHud('Story Mode 2/7 · Opening EU B2B Checkout', 32,
            'Selecting Yearly (€149/yr excl. VAT) to demonstrate live EU Reverse-Charge VAT calculation.',
            'Navigating to /order.php?plan=yearly — server recomputes VAT independently on POST.');
          schedule(function () {
            var st = loadState();
            if (st) { st.step = 'order'; saveState(st); }
            window.location.href = '/order.php?plan=yearly';
          }, 2600);
        }, 3200);
      }, 2800);
    }, 2600);
    return;
  }

  if (path === '/order.php') {
    var form = document.querySelector('form[action="order.php"]');
    var nameIn = document.getElementById('name');
    var emailIn = document.getElementById('email');
    var compChk = document.getElementById('is_company');
    var compIn = document.getElementById('company');
    var vatIn = document.getElementById('vat');
    var ctryIn = document.getElementById('country');
    var summaryBox = document.querySelector('.dark-summary');
    var demoEmail = 'demo.tour.' + Math.floor(1000 + Math.random() * 9000) + '@demo.test';

    setHud('Story Mode 2/7 · Live EU B2B Reverse-Charge Checkout', 38,
      'Typing a Dutch business customer (Bakker Automatisering BV) into the order form...',
      'Notice the dark VAT preview starts at € 180,29 (21% Belgian VAT) and flips automatically to € 149,00 (0% Reverse Charge)!');
    spotlight(summaryBox || form);

    schedule(function () {
      typeInto(nameIn, 'Pieter Bakker', function () {
        typeInto(emailIn, demoEmail, function () {
          if (compChk && !compChk.checked) {
            compChk.checked = true;
            compChk.dispatchEvent(new Event('change', { bubbles: true }));
          }
          typeInto(compIn, 'Bakker Automatisering BV', function () {
            if (ctryIn) {
              ctryIn.value = 'NL';
              ctryIn.dispatchEvent(new Event('change', { bubbles: true }));
            }
            typeInto(vatIn, 'NL123456789B01', function () {
              spotlight(summaryBox);
              setHud('Story Mode 2/7 · 0% EU Reverse Charge Applied!', 46,
                'VAT preview switched live to € 149,00 (0% Reverse Charge). Submitting order to the hosted payment simulator...',
                'POST /order.php validates VAT format, creates a Mollie-shaped payment row (no order yet!), and redirects to /pay/checkout.php.');
              schedule(function () {
                var st = loadState();
                if (st) { st.step = 'checkout'; saveState(st); }
                if (form) { form.submit(); }
              }, 2800);
            });
          });
        });
      });
    }, 1000);
    return;
  }

  if (path === '/pay/checkout.php') {
    var payIdInput = document.querySelector('input[name="id"]');
    var payId = payIdInput ? payIdInput.value : (new URLSearchParams(window.location.search).get('id') || '');
    var payBtn = document.querySelector('button[name="action"][value="pay"]');
    var sepaTab = document.querySelector('.pay-method[data-pay-method="sepa"]');

    if (payBtn) {
      setHud('Story Mode 3/7 · Hosted Payment Simulator', 54,
        'Showing Mollie-compatible checkout with Bancontact, Card, PayPal & SEPA OGM reference. Clicking Pay now...',
        'Clicking Pay sets payments.status="paid" and fires an ID-only POST webhook to n8n (http://n8n:5678/webhook/payment).');
      if (sepaTab) {
        sepaTab.click();
        spotlight(document.querySelector('[data-pay-panel="sepa"]'));
      }
      schedule(function () {
        spotlight(payBtn);
        var st = loadState();
        if (st) { st.step = 'paid_wait'; st.paymentId = payId; saveState(st); }
        payBtn.click();
      }, 2800);
    } else {
      // Paid confirmation screen on checkout.php
      setHud('Story Mode 3/7 · Payment Confirmed & Webhook Sent', 62,
        'Payment succeeded! n8n received the ID-only webhook, verified €149,00 via Bearer API, and created a gap-free invoice.',
        'Waiting for n8n + MariaDB create_invoice() then jumping directly to the generated invoice with live Belgian EPC SEPA QR...');
      var stNow = loadState();
      var pidToCheck = (stNow && stNow.paymentId) || payId;
      schedule(function () {
        fetch('/members/me.php', { credentials: 'same-origin' })
          .then(function (r) { return r.json(); })
          .then(function (me) {
            var fd = new FormData();
            fd.append('csrf', (me && me.csrf) || '');
            fd.append('action', 'latest_demo_invoice');
            fd.append('payment_id', pidToCheck);
            return fetch('/admin/demo-api.php', { method: 'POST', credentials: 'same-origin', body: fd });
          })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (res && res.ok && res.record && res.record.invoice_number) {
              var st2 = loadState();
              if (st2) { st2.step = 'invoice'; st2.invoiceNumber = res.record.invoice_number; saveState(st2); }
              window.location.href = '/admin/invoice.php?n=' + encodeURIComponent(res.record.invoice_number);
            } else {
              window.location.href = '/admin/invoices.php';
            }
          })
          .catch(function () { window.location.href = '/admin/invoices.php'; });
      }, 2600);
    }
    return;
  }

  if (path === '/order-done.php') {
    var pid = new URLSearchParams(window.location.search).get('id') || (existingState.paymentId || '');
    setHud('Story Mode 3/7 · Order Processed by n8n', 65,
      'Customer sees instant confirmation while n8n emailed their invoice and single-use bcrypt password setup link.',
      'Opening the real generated Belgian invoice + scannable EPC SEPA QR code in Admin...');
    schedule(function () {
      fetch('/members/me.php', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (me) {
          var fd = new FormData();
          fd.append('csrf', (me && me.csrf) || '');
          fd.append('action', 'latest_demo_invoice');
          fd.append('payment_id', pid);
          return fetch('/admin/demo-api.php', { method: 'POST', credentials: 'same-origin', body: fd });
        })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok && res.record && res.record.invoice_number) {
            window.location.href = '/admin/invoice.php?n=' + encodeURIComponent(res.record.invoice_number);
          } else {
            window.location.href = '/admin/kanban.php';
          }
        })
        .catch(function () { window.location.href = '/admin/kanban.php'; });
    }, 2400);
    return;
  }

  if (path === '/admin/invoice.php') {
    var epcPanel = document.querySelector('.invoice-epc-panel');
    spotlight(epcPanel || document.querySelector('.invoice'));
    setHud('Story Mode 4/7 · Gap-Free Invoice & Belgian EPC SEPA QR', 74,
      'Real sequential invoice with 0% EU Reverse Charge, Belgian Mod-97 +++OGM+++ reference, and phone-scannable EPC SEPA QR code.',
      'Pure offline ISO 18004 EC-M SVG (prints sharply to A4 PDF). Next: opening the AI Support Kanban & Finance Assistant...');
    schedule(function () {
      var st = loadState();
      if (st) { st.step = 'kanban'; saveState(st); }
      window.location.href = '/admin/kanban.php';
    }, 4500);
    return;
  }

  if (path === '/admin/kanban.php') {
    var profileStrip = document.querySelector('.profile-strip');
    var finBox = document.getElementById('finance-ai');
    var finBtn = document.querySelector('[data-finance-submit]');
    spotlight(profileStrip);
    setHud('Story Mode 5/7 · AI Kanban & Isolated Hermes Profiles', 84,
      'Support tickets flow through 3 isolated Hermes profiles (triage, writer, finance). Emails are NEVER auto-sent without human click.',
      'Querying the zero-PII Finance AI right now via AJAX (no page reload!) using read-only MCP aggregates...');
    schedule(function () {
      spotlight(finBox);
      if (finBtn) { finBtn.click(); }
      schedule(function () {
        setHud('Story Mode 6/7 · Handing Off to Dark Live Demo Studio', 94,
          'Finance AI answered inline from read-only MCP metrics. Now opening the Dark Live Demo Studio to run Idempotency, KBC CSV OGM Matcher, Prompt-Injection Defence & MCP Refusal!',
          'Navigating to /admin/dev.php?autoplay=backend#demo-studio — all remaining chapters execute automatically.');
        schedule(function () {
          clearState();
          window.location.href = '/admin/dev.php?autoplay=backend#demo-studio';
        }, 3200);
      }, 3400);
    }, 2600);
    return;
  }

  // Fallback on any other page while tour is active: offer direct jump to Live Demo Studio
  setHud('Story Mode Active', 90,
    'You navigated to ' + path + '. Click Next to jump to the Live Demo Studio or Exit Tour anytime.',
    'All demo records remain inspectable until you click Clean Demo Data.');
  pendingNext = function () {
    clearState();
    window.location.href = '/admin/dev.php?autoplay=backend#demo-studio';
  };
})();
