// LoopCasts motion, cursor sparkle halo, slide indicator, and accessible confirmation modal (strict CSP).
(function () {
  'use strict';
  document.documentElement.classList.add('has-js');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Multi-color animated typewriter for hero and scroll-triggered headings
  var typers = document.querySelectorAll('[data-typewriter]');
  if (typers.length && !reduced) {
    var startTypewriter = function (el, initialDelay) {
      if (el.getAttribute('data-typed') === '1') { return; }
      el.setAttribute('data-typed', '1');
      var full = (el.getAttribute('data-full-text') || el.textContent || '').trim();
      if (!full.length) { return; }
      el.textContent = '';
      var textNode = document.createTextNode('');
      var cursor = document.createElement('span');
      cursor.className = 'type-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      el.appendChild(textNode);
      el.appendChild(cursor);
      var i = 0;
      var tick = function () {
        i += 1;
        textNode.nodeValue = full.slice(0, i);
        if (i < full.length) {
          window.setTimeout(tick, 34);
        } else {
          window.setTimeout(function () { cursor.classList.add('is-done'); }, 1800);
        }
      };
      window.setTimeout(tick, initialDelay);
    };

    var scrollTypers = [];
    Array.prototype.forEach.call(typers, function (el) {
      var mode = el.getAttribute('data-typewriter') || '';
      var fullText = (el.textContent || '').trim();
      if (!fullText.length) { return; }
      if (mode === 'scroll' && 'IntersectionObserver' in window) {
        el.setAttribute('data-full-text', fullText);
        el.textContent = '';
        var idleCursor = document.createElement('span');
        idleCursor.className = 'type-cursor';
        idleCursor.setAttribute('aria-hidden', 'true');
        el.appendChild(idleCursor);
        scrollTypers.push(el);
      } else {
        startTypewriter(el, 160);
      }
    });

    if (scrollTypers.length) {
      var typeObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            typeObs.unobserve(entry.target);
            startTypewriter(entry.target, 140);
          }
        });
      }, { threshold: 0.35 });
      Array.prototype.forEach.call(scrollTypers, function (el) { typeObs.observe(el); });
    }
  }

  // 2. Fluid Full-Screen Organic Morphing Bubble & Wave Sparkles (disabled over header.bar)
  var canvases = document.querySelectorAll('canvas.sparkle-canvas');
  if (canvases.length) {
    var pointer = {
      tx: window.innerWidth * 0.5,
      ty: window.innerHeight * 0.5,
      vx: 0,
      vy: 0,
      lastX: window.innerWidth * 0.5,
      lastY: window.innerHeight * 0.5,
      active: false
    };

    var isOverHeader = function (ev) {
      if (ev.clientY <= 64) { return true; }
      return !!(ev.target && ev.target.closest && ev.target.closest('header.bar'));
    };

    window.addEventListener('pointermove', function (ev) {
      if (isOverHeader(ev)) {
        pointer.active = false;
        return;
      }
      var dvx = ev.clientX - pointer.lastX;
      var dvy = ev.clientY - pointer.lastY;
      pointer.lastX = ev.clientX;
      pointer.lastY = ev.clientY;
      pointer.vx = Math.max(-24, Math.min(24, pointer.vx * 0.55 + dvx * 0.45));
      pointer.vy = Math.max(-24, Math.min(24, pointer.vy * 0.55 + dvy * 0.45));
      pointer.tx = ev.clientX;
      pointer.ty = ev.clientY;
      pointer.active = true;
    }, { passive: true });

    document.addEventListener('mouseleave', function () { pointer.active = false; }, { passive: true });
    window.addEventListener('blur', function () { pointer.active = false; }, { passive: true });

    var clampVal = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };

    Array.prototype.forEach.call(canvases, function (canvas) {
      var ctx = canvas.getContext('2d');
      if (!ctx) { return; }
      var dark = canvas.getAttribute('data-theme') === 'dark';
      // 80% dominant Google 4 colors (blue, red, yellow, green) + 20% secondary purple & orange
      var palette = dark
        ? ['#8ab4f8', '#f28b82', '#fdd663', '#81c995', '#8ab4f8', '#f28b82', '#fdd663', '#81c995', '#a78bfa', '#fb923c']
        : ['#4285f4', '#ea4335', '#fbbc05', '#34a853', '#4285f4', '#ea4335', '#fbbc05', '#34a853', '#8b5cf6', '#f97316'];

      var subtle = canvas.classList.contains('sparkle-subtle');
      // 560 particles on landing/CTA (180 on wide auth backgrounds) spread across the viewport
      var particles = [];
      var count = subtle ? 180 : 560;
      for (var k = 0; k < count; k++) {
        var gx = ((k * 0.6180339887) % 1);
        var gy = ((k + 0.5) / count);
        var jitterX = Math.sin(k * 12.9898) * 0.055;
        var jitterY = Math.cos(k * 78.233) * 0.055;
        particles.push({
          nx: clampVal(gx + jitterX, 0.02, 0.98),
          ny: clampVal(gy + jitterY, 0.04, 0.97),
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          ready: false,
          phase: k * 0.53,
          freq: 0.0065 + (k % 7) * 0.0014,
          drift: 18 + (k % 5) * 5,
          dashLen: 6.2 + (k % 7) * 1.5,
          thick: 1.9 + (k % 4) * 0.42,
          colorOffset: (k % palette.length),
          baseAngle: (k * 2.399963) % (Math.PI * 2)
        });
      }

      var w = 0, h = 0, dpr = 1;
      var bubble = { x: 0, y: 0, vx: 0, vy: 0, init: false };
      var lastAnchor = { x: 0, y: 0 };
      var idleBlend = 1;

      var resize = function () {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        w = canvas.clientWidth || canvas.parentElement.clientWidth || 800;
        h = canvas.clientHeight || canvas.parentElement.clientHeight || 500;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        if (!bubble.init) {
          bubble.x = w * 0.56;
          bubble.y = h * 0.5;
          lastAnchor.x = bubble.x;
          lastAnchor.y = bubble.y;
          bubble.init = true;
        }
      };
      resize();
      window.addEventListener('resize', resize, { passive: true });

      var t = 0;
      var draw = function () {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        pointer.vx *= 0.85;
        pointer.vy *= 0.85;

        var rect = canvas.getBoundingClientRect();
        var cx = pointer.tx - rect.left;
        var cy = pointer.ty - rect.top;
        var tracking = !reduced && pointer.active && cy > 4 && cy < h + 120 && cx > -180 && cx < w + 180;

        if (tracking) {
          lastAnchor.x += (cx - lastAnchor.x) * 0.25;
          lastAnchor.y += (cy - lastAnchor.y) * 0.25;
          idleBlend = Math.max(0, idleBlend - 0.025);
        } else {
          idleBlend = Math.min(1, idleBlend + 0.006);
        }

        var idleX = w * (0.5 + 0.24 * Math.sin(t * 0.0055));
        var idleY = h * (0.5 + 0.16 * Math.cos(t * 0.0072));
        var targetBX = lastAnchor.x + (idleX - lastAnchor.x) * idleBlend;
        var targetBY = lastAnchor.y + (idleY - lastAnchor.y) * idleBlend;

        if (!reduced) {
          bubble.vx = (bubble.vx + (targetBX - bubble.x) * 0.028) * 0.86;
          bubble.vy = (bubble.vy + (targetBY - bubble.y) * 0.028) * 0.86;
          var bSpd = Math.sqrt(bubble.vx * bubble.vx + bubble.vy * bubble.vy);
          if (bSpd > 11) {
            bubble.vx = (bubble.vx / bSpd) * 11;
            bubble.vy = (bubble.vy / bSpd) * 11;
          }
          bubble.x += bubble.vx;
          bubble.y += bubble.vy;
        }

        var baseR = clampVal(Math.min(w, h) * 0.48, 280, 480);
        var breath = 1 + 0.13 * Math.sin(t * 0.022);
        var pointerSpeed = Math.sqrt(pointer.vx * pointer.vx + pointer.vy * pointer.vy);
        var activeBoost = tracking ? (1 + Math.min(0.85, pointerSpeed * 0.05)) : 1;
        var dragSpd = Math.sqrt(bubble.vx * bubble.vx + bubble.vy * bubble.vy);
        var dragAng = Math.atan2(bubble.vy, bubble.vx);
        var dragMag = dragSpd > 0.2 ? Math.min(1, dragSpd / 6) : 0;

        for (var j = 0; j < particles.length; j++) {
          var p = particles[j];
          var hx = p.nx * w + Math.cos(t * p.freq + p.phase) * p.drift;
          var hy = p.ny * h + Math.sin(t * p.freq * 0.88 + p.phase * 1.2) * p.drift;

          if (!p.ready) {
            p.x = hx;
            p.y = hy;
            p.ready = true;
          }

          var dx = p.x - bubble.x;
          var dy = p.y - bubble.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 1;
          var ang = Math.atan2(dy, dx);

          // Fluid slime-like multi-lobe boundary that squishes & stretches with cursor velocity
          var morph = 1
            + 0.34 * Math.sin(ang * 2 + t * 0.008)
            + 0.24 * Math.cos(ang * 3 - t * 0.0063 + Math.sin(t * 0.011))
            + 0.18 * Math.sin(ang * 4 + t * 0.0107)
            + 0.14 * Math.cos(ang * 5 - t * 0.0051)
            + 0.10 * Math.sin(ang * 7 + t * 0.0089);
          var dragStretch = dragMag > 0 ? (1 + 0.22 * Math.cos(ang - dragAng) * dragMag) : 1;
          var R = baseR * morph * dragStretch * breath;
          var band = Math.exp(-Math.pow((d - R * 0.38) / (R * 0.65), 2));
          var inZone = d < R * 1.55;
          var waveCrest = Math.sin(d * 0.022 - t * 0.032 + ang * 2);

          if (!reduced) {
            var nxDir = dx / d;
            var nyDir = dy / d;
            if (inZone) {
              // Gentle anchor retention + strong elastic pull toward morphed slime wave
              p.vx += (hx - p.x) * 0.008;
              p.vy += (hy - p.y) * 0.008;

              var crestR = R * 0.42 + Math.sin(ang * 3 - t * 0.016) * 20;
              var zoneFade = 1 - d / (R * 1.55);
              var radialForce = (crestR - d) * 0.017 * zoneFade * activeBoost + waveCrest * 0.42 * zoneFade;
              p.vx += nxDir * radialForce - nyDir * 0.15 * zoneFade;
              p.vy += nyDir * radialForce + nxDir * 0.15 * zoneFade;

              if (tracking) {
                var wake = zoneFade * 0.055;
                p.vx += pointer.vx * wake;
                p.vy += pointer.vy * wake;
              }
              // Tight inner cushion so sparkles hug right around the cursor
              if (d < 10) {
                var pushOut = (1 - d / 10) * 0.18;
                p.vx += nxDir * pushOut;
                p.vy += nyDir * pushOut;
              }
            } else {
              // Full-screen ambient particles drift gently in ocean wave current
              p.vx += (hx - p.x) * 0.015 + Math.cos(p.ny * 6 + t * 0.014) * 0.05;
              p.vy += (hy - p.y) * 0.015 + Math.sin(p.nx * 5 + t * 0.014) * 0.05;
            }

            p.vx *= 0.89;
            p.vy *= 0.89;
            p.x += p.vx;
            p.y += p.vy;
          }

          // Top-edge cutout so sparkles never overlap sticky header
          if (p.y < 14) { continue; }
          var topFade = p.y < 36 ? (p.y - 14) / 22 : 1;

          var intensity = Math.max(0, Math.min(1, band));
          var speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
          var len = 2.4 + intensity * (p.dashLen - 2.4 + waveCrest * 3.8) + Math.min(3.5, speed * 0.35);
          len = Math.max(2.2, Math.min(18.0, len));
          var thick = 1.9 + intensity * (p.thick - 1.9);
          var alpha = (dark ? 0.18 : (subtle ? 0.12 : 0.17))
            + intensity * (dark ? 0.68 : (subtle ? 0.38 : 0.72))
            + Math.max(0, waveCrest) * intensity * (subtle ? 0.06 : 0.16);
          alpha = Math.min(subtle ? 0.55 : 0.96, alpha) * topFade;
          if (alpha <= 0.02) { continue; }

          var colorSlot = Math.floor((((ang + Math.PI) / (Math.PI * 2)) * palette.length + t * 0.004 + p.colorOffset * 0.15) % palette.length);
          if (colorSlot < 0) { colorSlot += palette.length; }

          var rot = speed > 0.35
            ? Math.atan2(p.vy, p.vx)
            : (intensity > 0.25 ? ang + Math.sin(t * 0.02 + p.phase) * 0.25 : p.baseAngle + t * 0.006);

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(rot);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = palette[colorSlot];
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(-len * 0.5, -thick * 0.5, len, thick, thick * 0.5);
          } else {
            ctx.rect(-len * 0.5, -thick * 0.5, len, thick);
          }
          ctx.fill();
          ctx.restore();
        }

        t += 1;
        if (!reduced) {
          window.requestAnimationFrame(draw);
        }
      };
      draw();
    });
  }

  // 3. Scroll reveal + Slide-dot rail active indicator
  var reveals = document.querySelectorAll('.reveal');
  if (reveals.length) {
    if (!reduced && 'IntersectionObserver' in window) {
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12 });
      Array.prototype.forEach.call(reveals, function (el) { obs.observe(el); });
    } else {
      Array.prototype.forEach.call(reveals, function (el) { el.classList.add('is-visible'); });
    }
  }

  var slides = document.querySelectorAll('[data-slide-id]');
  var dots = document.querySelectorAll('.slide-dot[data-dot]');
  var dotRail = document.querySelector('.slide-dots');
  if (slides.length && dots.length && 'IntersectionObserver' in window) {
    var slideObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          var id = entry.target.getAttribute('data-slide-id');
          if (dotRail) { dotRail.setAttribute('data-active-slide', id); }
          Array.prototype.forEach.call(dots, function (d) {
            d.classList.toggle('is-active', d.getAttribute('data-dot') === id);
          });
        }
      });
    }, { threshold: 0.5 });
    Array.prototype.forEach.call(slides, function (s) { slideObs.observe(s); });
  }

  // 4. Filterable course catalogue
  var courseRows = document.querySelectorAll('.course-row');
  var filterBtns = document.querySelectorAll('.pill-filter[data-level]');
  var searchBox = document.getElementById('course-search');
  var countEl = document.getElementById('course-count');
  if (courseRows.length && (filterBtns.length || searchBox)) {
    var activeLevel = 'all';
    var applyCourseFilter = function () {
      var q = searchBox ? searchBox.value.trim().toLowerCase() : '';
      var shown = 0;
      Array.prototype.forEach.call(courseRows, function (row) {
        var lvl = row.getAttribute('data-level') || '';
        var text = (row.textContent || '').toLowerCase();
        var ok = (activeLevel === 'all' || lvl === activeLevel) && (q === '' || text.indexOf(q) !== -1);
        row.hidden = !ok;
        if (ok) {
          shown += 1;
          if (!reduced) {
            row.classList.remove('row-enter');
            void row.offsetWidth;
            row.classList.add('row-enter');
          }
        }
      });
      if (countEl) {
        countEl.textContent = shown + (shown === 1 ? ' course' : ' courses');
      }
    };
    Array.prototype.forEach.call(filterBtns, function (btn) {
      btn.addEventListener('click', function () {
        activeLevel = btn.getAttribute('data-level') || 'all';
        Array.prototype.forEach.call(filterBtns, function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        applyCourseFilter();
      });
    });
    if (searchBox) {
      searchBox.addEventListener('input', applyCourseFilter);
    }
  }

  // 5. Interactive color-coded "How LoopCasts works" stepper (tabs, next button, arrow keys)
  var stepper = document.querySelector('.stepper');
  var stepTabs = document.querySelectorAll('.step-tab[data-step]');
  var stepPanels = document.querySelectorAll('.step-panel[data-step-panel]');
  var stepNextBtns = document.querySelectorAll('.step-next[data-step-next]');
  if (stepTabs.length && stepPanels.length) {
    var darkStage = document.querySelector('.stepper .dark-stage');
    var stepTypeTimer = null;
    Array.prototype.forEach.call(stepPanels, function (panel) {
      var heading = panel.querySelector('h3');
      if (heading) { heading.setAttribute('data-full-title', (heading.textContent || '').trim()); }
    });

    var typeStepPanel = function (panel) {
      if (!panel || reduced) { return; }
      if (stepTypeTimer) {
        window.clearTimeout(stepTypeTimer);
        stepTypeTimer = null;
      }
      // Restore full text on all step headings cleanly before typing the active one
      Array.prototype.forEach.call(stepPanels, function (p) {
        var h = p.querySelector('h3');
        if (h && h.hasAttribute('data-full-title')) {
          h.textContent = h.getAttribute('data-full-title');
        }
      });
      var heading = panel.querySelector('h3');
      var fullTitle = heading ? (heading.getAttribute('data-full-title') || '') : '';
      if (!heading || !fullTitle.length) { return; }

      heading.textContent = '';
      var tNode = document.createTextNode('');
      var caret = document.createElement('span');
      caret.className = 'type-cursor';
      caret.setAttribute('aria-hidden', 'true');
      heading.appendChild(tNode);
      heading.appendChild(caret);

      var idxChar = 0;
      var stepTick = function () {
        idxChar += 1;
        tNode.nodeValue = fullTitle.slice(0, idxChar);
        if (idxChar < fullTitle.length) {
          stepTypeTimer = window.setTimeout(stepTick, 24);
        } else {
          stepTypeTimer = window.setTimeout(function () { caret.classList.add('is-done'); }, 900);
        }
      };
      stepTypeTimer = window.setTimeout(stepTick, 60);
    };

    var activateStep = function (target, focusTab) {
      if (!target) { return; }
      if (stepper) { stepper.setAttribute('data-active-step', target); }
      if (darkStage && !reduced) {
        darkStage.classList.remove('is-shifting');
        void darkStage.offsetWidth;
        darkStage.classList.add('is-shifting');
      }
      Array.prototype.forEach.call(stepTabs, function (t) {
        var active = t.getAttribute('data-step') === target;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        if (active && focusTab) { t.focus(); }
      });
      Array.prototype.forEach.call(stepPanels, function (panel) {
        var match = panel.getAttribute('data-step-panel') === target;
        panel.hidden = !match;
        if (match && !reduced) {
          panel.classList.remove('is-animating');
          void panel.offsetWidth;
          panel.classList.add('is-animating');
          typeStepPanel(panel);
        }
      });
    };

    if (stepper && !reduced && 'IntersectionObserver' in window) {
      var stepperObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            stepperObs.unobserve(stepper);
            var activePanel = stepper.querySelector('.step-panel:not([hidden])');
            typeStepPanel(activePanel);
          }
        });
      }, { threshold: 0.35 });
      stepperObs.observe(stepper);
    }

    Array.prototype.forEach.call(stepTabs, function (tab, idx) {
      tab.addEventListener('click', function () {
        activateStep(tab.getAttribute('data-step'), false);
      });
      tab.addEventListener('keydown', function (ev) {
        var nextIdx = null;
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
          nextIdx = (idx + 1) % stepTabs.length;
        } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
          nextIdx = (idx - 1 + stepTabs.length) % stepTabs.length;
        }
        if (nextIdx !== null) {
          ev.preventDefault();
          activateStep(stepTabs[nextIdx].getAttribute('data-step'), true);
        }
      });
    });

    Array.prototype.forEach.call(stepNextBtns, function (btn) {
      btn.addEventListener('click', function () {
        activateStep(btn.getAttribute('data-step-next'), false);
      });
    });
  }

  // 7. Page scroll progress, scroll-driven size morphing ([data-scroll-scale]), counters, & payment redirects
  var scaleEls = document.querySelectorAll('[data-scroll-scale]');
  var progressBar = document.querySelector('.scroll-progress-bar');
  if (scaleEls.length || progressBar) {
    if (reduced) {
      Array.prototype.forEach.call(scaleEls, function (el) {
        el.style.setProperty('--scroll-p', '1');
      });
      document.documentElement.style.setProperty('--page-scroll', '0');
    } else {
      var scaleTicking = false;
      var updateScrollScales = function () {
        scaleTicking = false;
        var vh = window.innerHeight || 800;
        var maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
        var pageRatio = Math.max(0, Math.min(1, (window.scrollY || window.pageYOffset || 0) / maxScroll));
        document.documentElement.style.setProperty('--page-scroll', pageRatio.toFixed(4));

        Array.prototype.forEach.call(scaleEls, function (el) {
          var mode = el.getAttribute('data-scroll-scale') || 'card';
          var rect = el.getBoundingClientRect();
          var elCenter = rect.top + rect.height * 0.5;
          var dist = Math.abs(elCenter - vh * 0.5);
          var plateau = mode === 'dark' ? vh * 0.08 : vh * 0.05;
          var span = mode === 'stage' ? vh * 0.54 : (mode === 'dark' ? vh * 0.62 : vh * 0.56);
          var raw = Math.max(0, Math.min(1, 1 - Math.max(0, dist - plateau) / Math.max(200, span)));
          var eased = raw * raw * (3 - 2 * raw);
          el.style.setProperty('--scroll-p', eased.toFixed(4));
        });
      };
      var scheduleScrollScale = function () {
        if (!scaleTicking) {
          scaleTicking = true;
          window.requestAnimationFrame(updateScrollScales);
        }
      };
      updateScrollScales();
      window.addEventListener('scroll', scheduleScrollScale, { passive: true });
      window.addEventListener('resize', scheduleScrollScale, { passive: true });
    }
  }

  // Automatic redirect from hosted test checkout confirmation to /order-done.php
  var autoRedir = document.querySelector('[data-auto-redirect]');
  if (autoRedir) {
    var redirUrl = autoRedir.getAttribute('data-auto-redirect') || '';
    if (redirUrl.charAt(0) === '/' && redirUrl.charAt(1) !== '/') {
      var redirDelay = parseInt(autoRedir.getAttribute('data-redirect-delay') || '1200', 10);
      window.setTimeout(function () { window.location.assign(redirUrl); }, isNaN(redirDelay) ? 1200 : redirDelay);
    }
  }

  // Auto-refresh /order-done.php up to 4 times while n8n finishes creating the invoice
  var pollEl = document.querySelector('[data-poll-reload]');
  if (pollEl && window.sessionStorage) {
    var pollKey = 'lc_poll_' + (window.location.search || '');
    var pollCount = parseInt(window.sessionStorage.getItem(pollKey) || '0', 10);
    if (pollCount < 4) {
      var pollMs = parseInt(pollEl.getAttribute('data-poll-reload') || '2500', 10);
      window.setTimeout(function () {
        window.sessionStorage.setItem(pollKey, String(pollCount + 1));
        window.location.reload();
      }, isNaN(pollMs) ? 2500 : pollMs);
    }
  }

  var countGroups = document.querySelectorAll('.stat-strip, .kpi-grid');
  if (countGroups.length && !reduced && 'IntersectionObserver' in window) {
    var countObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) { return; }
        var group = entry.target;
        countObs.unobserve(group);
        var vals = group.querySelectorAll('[data-count-to]');
        if (!vals.length) { return; }
        var duration = 850;
        var start = window.performance ? window.performance.now() : Date.now();
        var tickCounters = function (now) {
          var ts = typeof now === 'number' ? now : Date.now();
          var u = Math.min(1, (ts - start) / duration);
          var ease = 1 - Math.pow(1 - u, 3);
          Array.prototype.forEach.call(vals, function (el) {
            var target = parseInt(el.getAttribute('data-count-to') || '0', 10);
            var prefix = el.getAttribute('data-count-prefix') || '';
            var suffix = el.getAttribute('data-count-suffix') || '';
            var val = Math.round(target * ease);
            var numStr = target >= 1000 ? val.toLocaleString('en-US') : String(val);
            el.textContent = prefix + numStr + suffix;
          });
          if (u < 1) {
            window.requestAnimationFrame(tickCounters);
          }
        };
        window.requestAnimationFrame(tickCounters);
      });
    }, { threshold: 0.25 });
    Array.prototype.forEach.call(countGroups, function (grp) {
      if (grp.querySelector('[data-count-to]')) { countObs.observe(grp); }
    });
  }

  // 8. Looping LoopCasts footer wordmark (moves last letter to front cleanly on repeat)
  var wm = document.querySelector('[data-loop-wordmark]');
  if (wm && !reduced) {
    var wmText = (wm.textContent || '').trim();
    if (wmText.length > 1) {
      wm.textContent = '';
      var accents = ['wm-b', 'wm-r', 'wm-y', 'wm-g', 'wm-p', 'wm-o'];
      for (var wi = 0; wi < wmText.length; wi++) {
        var ch = document.createElement('span');
        ch.className = 'wm-char';
        ch.textContent = wmText.charAt(wi);
        wm.appendChild(ch);
      }

      var wmVisible = false;
      var wmRunning = false;
      var wmStep = 0;
      var wmTimer = null;

      var scheduleWm = function (delayMs) {
        if (wmTimer) { window.clearTimeout(wmTimer); }
        wmTimer = window.setTimeout(runWmLoop, delayMs);
      };

      var runWmLoop = function () {
        if (!wmVisible || wmRunning) { return; }
        wmRunning = true;
        wm.classList.remove('wm-rest');
        var last = wm.lastElementChild;
        if (!last) { wmRunning = false; return; }
        var cls = accents[wmStep % accents.length];
        last.classList.add('wm-out', cls);
        window.setTimeout(function () {
          last.classList.remove('wm-out');
          wm.insertBefore(last, wm.firstElementChild);
          last.classList.add('wm-in');
          window.setTimeout(function () {
            last.classList.remove('wm-in', cls);
            wmStep = (wmStep + 1) % wmText.length;
            wmRunning = false;
            if (wmStep === 0) {
              wm.classList.add('wm-rest');
              scheduleWm(2200);
            } else {
              scheduleWm(950);
            }
          }, 320);
        }, 280);
      };

      if ('IntersectionObserver' in window) {
        var wmObs = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            wmVisible = entry.isIntersecting;
            if (wmVisible && !wmRunning) { scheduleWm(600); }
          });
        }, { threshold: 0.25 });
        wmObs.observe(wm);
      } else {
        wmVisible = true;
        scheduleWm(600);
      }
    }
  }

  // 9. Sub-page helpers: password visibility toggle & live character counter
  var pwBtns = document.querySelectorAll('[data-toggle-password]');
  Array.prototype.forEach.call(pwBtns, function (btn) {
    var targetId = btn.getAttribute('data-toggle-password');
    var input = targetId ? document.getElementById(targetId) : null;
    if (!input) { return; }
    btn.addEventListener('click', function () {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.classList.toggle('is-showing', show);
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });

  var countInputs = document.querySelectorAll('[data-char-count]');
  Array.prototype.forEach.call(countInputs, function (el) {
    var max = parseInt(el.getAttribute('data-char-count') || '2000', 10);
    var out = el.id ? document.getElementById(el.id + '-count') : null;
    if (!out || isNaN(max)) { return; }
    var syncCount = function () {
      out.textContent = (el.value ? el.value.length : 0) + ' / ' + max + ' characters';
    };
    syncCount();
    el.addEventListener('input', syncCount);
  });

  var pwStrengthLists = document.querySelectorAll('[data-pw-strength]');
  Array.prototype.forEach.call(pwStrengthLists, function (list) {
    var inputId = list.getAttribute('data-pw-strength');
    var input = inputId ? document.getElementById(inputId) : null;
    if (!input) { return; }
    var rules = {
      len: list.querySelector('[data-rule="len"]'),
      'case': list.querySelector('[data-rule="case"]'),
      num: list.querySelector('[data-rule="num"]'),
      sym: list.querySelector('[data-rule="sym"]')
    };
    var checkRules = function () {
      var v = input.value || '';
      if (rules.len) { rules.len.classList.toggle('is-met', v.length >= 8); }
      if (rules['case']) { rules['case'].classList.toggle('is-met', /[a-z]/.test(v) && /[A-Z]/.test(v)); }
      if (rules.num) { rules.num.classList.toggle('is-met', /\d/.test(v)); }
      if (rules.sym) { rules.sym.classList.toggle('is-met', /[^A-Za-z0-9]/.test(v)); }
    };
    checkRules();
    input.addEventListener('input', checkRules);
  });

  // 10. Mollie-style payment method switcher & processing -> green checkmark transition
  var payTabs = document.querySelectorAll('[data-pay-method]');
  var payPanels = document.querySelectorAll('[data-pay-panel]');
  if (payTabs.length && payPanels.length) {
    Array.prototype.forEach.call(payTabs, function (tab) {
      tab.addEventListener('click', function () {
        var method = tab.getAttribute('data-pay-method');
        Array.prototype.forEach.call(payTabs, function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        Array.prototype.forEach.call(payPanels, function (panel) {
          panel.hidden = panel.getAttribute('data-pay-panel') !== method;
        });
      });
    });
  }

  var payFlow = document.querySelector('[data-pay-flow="paid"]');
  if (payFlow) {
    var payMsg = payFlow.querySelector('[data-pay-msg]');
    if (reduced) {
      payFlow.classList.add('is-done');
      if (payMsg) { payMsg.textContent = 'Payment confirmed! Taking you to your order\u2026'; }
    } else {
      window.setTimeout(function () {
        if (payMsg) { payMsg.textContent = 'Notifying LoopCasts webhook\u2026'; }
      }, 520);
      window.setTimeout(function () {
        payFlow.classList.add('is-done');
        if (payMsg) { payMsg.textContent = 'Payment confirmed! Taking you to your order\u2026'; }
      }, 1150);
    }
  }

  // 11. Ghent studio milestones, member course video playlist, admin auto-filter, & quick ticket templates
  var milestoneBox = document.querySelector('[data-milestones]');
  if (milestoneBox) {
    var mTabs = milestoneBox.querySelectorAll('[data-milestone]');
    var mDetail = document.getElementById('milestone-detail');
    var selectMilestone = function (tab) {
      Array.prototype.forEach.call(mTabs, function (t) {
        var active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (mDetail) {
        var tone = tab.getAttribute('data-milestone-tone') || 'b';
        mDetail.textContent = tab.getAttribute('data-milestone-text') || '';
        mDetail.className = 'milestone-detail tone-' + tone;
      }
    };
    Array.prototype.forEach.call(mTabs, function (tab) {
      tab.addEventListener('click', function () { selectMilestone(tab); });
      tab.addEventListener('mouseenter', function () { selectMilestone(tab); });
    });
  }

  var lessonBtns = document.querySelectorAll('[data-lesson-btn]');
  if (lessonBtns.length) {
    var pTitle = document.getElementById('player-title');
    var pDur = document.getElementById('player-duration');
    var pSum = document.getElementById('player-summary');
    Array.prototype.forEach.call(lessonBtns, function (btn) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(lessonBtns, function (b) { b.classList.toggle('is-active', b === btn); });
        if (pTitle) { pTitle.textContent = btn.getAttribute('data-lesson-title') || ''; }
        if (pDur) { pDur.textContent = btn.getAttribute('data-lesson-duration') || ''; }
        if (pSum) { pSum.textContent = btn.getAttribute('data-lesson-summary') || ''; }
      });
    });
  }

  var autoForms = document.querySelectorAll('form[data-auto-filter]');
  if (autoForms.length) {
    if (window.sessionStorage) {
      try {
        var saved = JSON.parse(window.sessionStorage.getItem('lc_admin_focus') || 'null');
        if (saved && saved.path === window.location.pathname && saved.name) {
          var restoreEl = document.querySelector('form[data-auto-filter] [name="' + saved.name + '"]');
          if (restoreEl) {
            restoreEl.focus();
            if (typeof restoreEl.setSelectionRange === 'function' && typeof saved.pos === 'number') {
              restoreEl.setSelectionRange(saved.pos, saved.pos);
            }
          }
          window.sessionStorage.removeItem('lc_admin_focus');
        }
      } catch (err) { /* ignore storage parse issues */ }
    }
    Array.prototype.forEach.call(autoForms, function (form) {
      var debounceTimer = null;
      var submitWithFocus = function (el) {
        if (window.sessionStorage && el && el.name) {
          var pos = typeof el.selectionStart === 'number' ? el.selectionStart : null;
          window.sessionStorage.setItem('lc_admin_focus', JSON.stringify({
            path: window.location.pathname,
            name: el.name,
            pos: pos
          }));
        }
        form.submit();
      };
      form.addEventListener('change', function (ev) {
        if (ev.target && ev.target.tagName === 'SELECT') {
          submitWithFocus(ev.target);
        }
      });
      var searchInputs = form.querySelectorAll('input[type="search"]');
      Array.prototype.forEach.call(searchInputs, function (inp) {
        inp.addEventListener('input', function () {
          if (debounceTimer) { window.clearTimeout(debounceTimer); }
          debounceTimer = window.setTimeout(function () { submitWithFocus(inp); }, 350);
        });
      });
    });
  }

  var fillBtns = document.querySelectorAll('[data-fill-reply]');
  if (fillBtns.length) {
    var replyBox = document.getElementById('reply');
    Array.prototype.forEach.call(fillBtns, function (btn) {
      btn.addEventListener('click', function () {
        if (!replyBox) { return; }
        replyBox.value = (btn.getAttribute('data-fill-reply') || '').replace(/\\n/g, '\n');
        replyBox.focus();
      });
    });
  }

  // 6. Accessible confirmation modal for forms/buttons with [data-confirm]
  var dialog = null;
  var dlgMsg = null;
  var dlgYes = null;
  var pendingForm = null;
  var pendingButton = null;

  function ensureDialog() {
    if (dialog) { return; }
    dialog = document.createElement('dialog');
    dialog.className = 'confirm-dialog';
    dialog.setAttribute('aria-labelledby', 'confirm-title');

    var h2 = document.createElement('h2');
    h2.id = 'confirm-title';
    h2.textContent = 'Please confirm';

    dlgMsg = document.createElement('p');
    var actions = document.createElement('div');
    actions.className = 'confirm-actions';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-quiet btn-sm';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', function () { dialog.close(); });

    dlgYes = document.createElement('button');
    dlgYes.type = 'button';
    dlgYes.className = 'btn btn-sm';
    dlgYes.textContent = 'Confirm';
    dlgYes.addEventListener('click', function () {
      var form = pendingForm;
      var btn = pendingButton;
      pendingForm = null;
      pendingButton = null;
      dialog.close();
      if (form) {
        if (btn && btn.name) {
          var hidden = document.createElement('input');
          hidden.type = 'hidden';
          hidden.name = btn.name;
          hidden.value = btn.value;
          form.appendChild(hidden);
        }
        form.setAttribute('data-confirmed', '1');
        form.submit();
      }
    });

    actions.appendChild(cancelBtn);
    actions.appendChild(dlgYes);
    dialog.appendChild(h2);
    dialog.appendChild(dlgMsg);
    dialog.appendChild(actions);
    document.body.appendChild(dialog);
  }

  function askConfirm(message, isDanger, form, btn) {
    if (!window.HTMLDialogElement) {
      return window.confirm(message);
    }
    ensureDialog();
    dlgMsg.textContent = message;
    dlgYes.className = isDanger ? 'btn btn-danger btn-sm' : 'btn btn-sm';
    pendingForm = form;
    pendingButton = btn || null;
    dialog.showModal();
    return false;
  }

  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    if (!form || !form.getAttribute) { return; }
    if (form.getAttribute('data-confirmed') === '1') { return; }
    var msg = form.getAttribute('data-confirm');
    if (msg) {
      ev.preventDefault();
      askConfirm(msg, form.getAttribute('data-confirm-danger') === '1', form, null);
    }
  });

  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-confirm]') : null;
    if (!btn || !btn.form) { return; }
    if (btn.form.getAttribute('data-confirmed') === '1') { return; }
    ev.preventDefault();
    askConfirm(btn.getAttribute('data-confirm'), btn.getAttribute('data-confirm-danger') === '1', btn.form, btn);
  });
})();
