// LoopCasts motion, cursor sparkle halo, slide indicator, and accessible confirmation modal (strict CSP).
(function () {
  'use strict';
  document.documentElement.classList.add('has-js');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  var saveData = !!(conn && conn.saveData);
  var isMobileTouch = isCoarse || window.innerWidth < 768;
  var isVeryWeak = saveData
    || (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2)
    || (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2);
  var isLowPower = isMobileTouch || isVeryWeak
    || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)
    || (navigator.deviceMemory && navigator.deviceMemory <= 4);

  // 1. Multi-color animated typewriter (wall-clock rAF so navigation loads never stall or blank out)
  var typers = document.querySelectorAll('[data-typewriter]');
  if (typers.length && !reduced) {
    var nowMs = function () { return window.performance ? window.performance.now() : Date.now(); };
    var startTypewriter = function (el, initialDelay) {
      if (el.getAttribute('data-typed') === '1') { return; }
      el.setAttribute('data-typed', '1');
      var full = (el.getAttribute('data-full-text') || el.textContent || '').trim();
      if (!full.length) { return; }
      el.setAttribute('data-full-text', full);
      el.textContent = '';
      var textNode = document.createTextNode('');
      var cursor = document.createElement('span');
      cursor.className = 'type-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      el.appendChild(textNode);
      el.appendChild(cursor);

      var startedAt = nowMs() + initialDelay;
      var stepType = function (ts) {
        var elapsed = (typeof ts === 'number' ? ts : nowMs()) - startedAt;
        if (elapsed > 0) {
          var count = Math.min(full.length, Math.floor(elapsed / 31) + 1);
          if (textNode.nodeValue.length !== count) {
            textNode.nodeValue = full.slice(0, count);
          }
          if (count >= full.length) {
            window.setTimeout(function () { cursor.classList.add('is-done'); }, 1500);
            return;
          }
        }
        window.requestAnimationFrame(stepType);
      };
      window.requestAnimationFrame(stepType);
    };

    var scrollTypers = [];
    Array.prototype.forEach.call(typers, function (el) {
      var mode = el.getAttribute('data-typewriter') || '';
      var fullText = (el.textContent || '').trim();
      if (!fullText.length) { return; }
      el.setAttribute('data-full-text', fullText);
      if (mode === 'scroll' && 'IntersectionObserver' in window) {
        var r = el.getBoundingClientRect();
        var vh = window.innerHeight || 800;
        if (r.top < vh * 0.95 && r.bottom > 0) {
          startTypewriter(el, 80);
        } else {
          el.textContent = '';
          var idleCursor = document.createElement('span');
          idleCursor.className = 'type-cursor';
          idleCursor.setAttribute('aria-hidden', 'true');
          el.appendChild(idleCursor);
          scrollTypers.push(el);
        }
      } else {
        startTypewriter(el, 80);
      }
    });

    if (scrollTypers.length) {
      var typeObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            typeObs.unobserve(entry.target);
            startTypewriter(entry.target, 80);
          }
        });
      }, { threshold: 0.05, rootMargin: '60px 0px' });
      Array.prototype.forEach.call(scrollTypers, function (el) { typeObs.observe(el); });
    }
  }

  // 2. Optimized Fluid Bubble & Wave Sparkles (larger radius + visibility gating + cached rect + zero roundRect allocs)
  var canvases = document.querySelectorAll('canvas.sparkle-canvas');
  if (canvases.length && isVeryWeak) {
    Array.prototype.forEach.call(canvases, function (canvas) { canvas.hidden = true; });
  } else if (canvases.length) {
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

    if (!isMobileTouch) {
      window.addEventListener('pointermove', function (ev) {
        if (ev.pointerType === 'touch' || ev.pointerType === 'pen') {
          pointer.active = false;
          return;
        }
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
    }

    document.addEventListener('mouseleave', function () { pointer.active = false; }, { passive: true });
    window.addEventListener('blur', function () { pointer.active = false; }, { passive: true });

    var clampVal = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
    var LUT_SIZE = 64;
    var TWO_PI = Math.PI * 2;
    var LUT_SCALE = LUT_SIZE / TWO_PI;

    Array.prototype.forEach.call(canvases, function (canvas) {
      var ctx = canvas.getContext('2d', { alpha: true, desynchronized: true }) || canvas.getContext('2d');
      if (!ctx) { return; }
      var dark = canvas.getAttribute('data-theme') === 'dark';
      var palette = dark
        ? ['#8ab4f8', '#f28b82', '#fdd663', '#81c995', '#8ab4f8', '#f28b82', '#fdd663', '#81c995', '#a78bfa', '#fb923c']
        : ['#4285f4', '#ea4335', '#fbbc05', '#34a853', '#4285f4', '#ea4335', '#fbbc05', '#34a853', '#8b5cf6', '#f97316'];

      var subtle = canvas.classList.contains('sparkle-subtle');
      var count = subtle ? (isLowPower ? 50 : 120) : (isLowPower ? 120 : 320);
      var particles = [];
      for (var k = 0; k < count; k++) {
        var gx = ((k * 0.6180339887) % 1);
        var gy = ((k + 0.5) / count);
        particles.push({
          nx: clampVal(gx + Math.sin(k * 12.9898) * 0.055, 0.02, 0.98),
          ny: clampVal(gy + Math.cos(k * 78.233) * 0.055, 0.04, 0.97),
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          ready: false,
          phase: k * 0.53,
          freq: 0.0065 + (k % 7) * 0.0014,
          drift: 18 + (k % 5) * 5,
          dashLen: 7.0 + (k % 7) * 1.6,
          thick: 2.0 + (k % 4) * 0.45,
          colorOffset: (k % palette.length),
          baseAngle: (k * 2.399963) % TWO_PI
        });
      }

      var morphLUT = new Float32Array(LUT_SIZE);
      var w = 0, h = 0, dpr = 1;
      var rectLeft = 0, rectTop = 0, rectDirty = true;
      var bubble = { x: 0, y: 0, vx: 0, vy: 0, init: false };
      var lastAnchor = { x: 0, y: 0 };
      var idleBlend = 1;
      var initRect = canvas.getBoundingClientRect();
      var inView = initRect.top < (window.innerHeight || 800) + 120 && initRect.bottom > -120;
      var bufferReleased = false;
      var rafId = 0;
      var disabled = false;

      var updateRect = function () {
        var r = canvas.getBoundingClientRect();
        rectLeft = r.left;
        rectTop = r.top;
        rectDirty = false;
      };

      var releaseBuffer = function () {
        if (bufferReleased) { return; }
        canvas.width = 1;
        canvas.height = 1;
        bufferReleased = true;
      };

      var resize = function () {
        if (disabled || (!reduced && !inView)) {
          releaseBuffer();
          return;
        }
        dpr = 1;
        w = canvas.clientWidth || (canvas.parentElement ? canvas.parentElement.clientWidth : 0) || 800;
        h = canvas.clientHeight || (canvas.parentElement ? canvas.parentElement.clientHeight : 0) || 500;
        canvas.width = Math.max(1, Math.floor(w * dpr));
        canvas.height = Math.max(1, Math.floor(h * dpr));
        bufferReleased = false;
        updateRect();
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
      window.addEventListener('scroll', function () { rectDirty = true; }, { passive: true });

      var t = 0;
      var lastDrawMs = 0;
      var slowFrames = 0;
      var criticalSlowFrames = 0;
      var drawStride = 1;
      var minFrameMs = isLowPower ? 33 : 16;
      var draw = function (frameTs) {
        rafId = 0;
        if (disabled) { return; }
        if (!reduced && (!inView || document.hidden)) { return; }
        var now = typeof frameTs === 'number' ? frameTs : (window.performance ? window.performance.now() : Date.now());
        if (!reduced && lastDrawMs > 0) {
          var dt = now - lastDrawMs;
          if (dt < minFrameMs) {
            rafId = window.requestAnimationFrame(draw);
            return;
          }
          if (drawStride === 1 && dt > 45 && dt < 250) {
            slowFrames += 1;
            if (slowFrames >= 10) {
              drawStride = 2;
              slowFrames = 0;
            }
          } else if (drawStride === 2 && dt > 55 && dt < 250) {
            criticalSlowFrames += 1;
            if (criticalSlowFrames >= 12) {
              disabled = true;
              canvas.hidden = true;
              releaseBuffer();
              return;
            }
          } else if (dt <= 38) {
            slowFrames = 0;
            criticalSlowFrames = 0;
          }
        }
        lastDrawMs = now;
        if (bufferReleased || canvas.width <= 1) { resize(); }
        if (rectDirty) { updateRect(); }

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        pointer.vx *= 0.85;
        pointer.vy *= 0.85;

        var cx = pointer.tx - rectLeft;
        var cy = pointer.ty - rectTop;
        var tracking = !reduced && !isMobileTouch && pointer.active && cy > 4 && cy < h + 140 && cx > -220 && cx < w + 220;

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

        // Freer, unpredictable autonomous pulsing & non-repeating organic morph LUT around cursor
        var baseR = clampVal(Math.min(w, h) * 0.68, 400, 700);
        var breath = 1 + 0.24 * Math.sin(t * 0.019) + 0.11 * Math.cos(t * 0.0083 + 1.1);
        var pointerSpeed = Math.sqrt(pointer.vx * pointer.vx + pointer.vy * pointer.vy);
        var activeBoost = tracking ? (1 + Math.min(0.85, pointerSpeed * 0.05)) : 1;
        var dragSpd = Math.sqrt(bubble.vx * bubble.vx + bubble.vy * bubble.vy);
        var dragAng = Math.atan2(bubble.vy, bubble.vx);
        var dragMag = dragSpd > 0.2 ? Math.min(1, dragSpd / 6) : 0;
        var w1 = 0.18;
        var w2 = 0.28 + 0.16 * Math.sin(t * 0.0047);
        var w3 = 0.24 + 0.15 * Math.cos(t * 0.0061 + 0.8);
        var w4 = 0.18 + 0.12 * Math.sin(t * 0.0089 + 1.9);
        var w5 = 0.14 + 0.10 * Math.cos(t * 0.0053 + 2.4);
        var p3 = Math.sin(t * 0.0113);
        var p5 = Math.cos(t * 0.0097);
        for (var a = 0; a < LUT_SIZE; a++) {
          var aa = (a / LUT_SIZE) * TWO_PI;
          var m = 1
            + w1 * Math.sin(aa + t * 0.0037)
            + w2 * Math.sin(aa * 2 + t * 0.0081)
            + w3 * Math.cos(aa * 3 - t * 0.0063 + p3)
            + w4 * Math.sin(aa * 4 + t * 0.0107)
            + w5 * Math.cos(aa * 5 - t * 0.0051 + p5);
          var stretch = dragMag > 0 ? (1 + 0.22 * Math.cos(aa - dragAng) * dragMag) : 1;
          morphLUT[a] = baseR * Math.max(0.45, m) * stretch * breath;
        }

        var tCos = Math.cos(t * 0.014) * 0.05;
        var tSin = Math.sin(t * 0.014) * 0.05;

        for (var j = 0; j < particles.length; j += drawStride) {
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
          var lutIdx = Math.floor(((ang < 0 ? ang + TWO_PI : ang) * LUT_SCALE)) & 63;
          var R = morphLUT[lutIdx];
          var band = Math.exp(-Math.pow((d - R * 0.14) / (R * 0.88), 2));
          var zoneLimit = R * 1.65;
          var inZone = d < zoneLimit;
          var waveCrest = Math.sin(d * 0.02 - t * 0.032 + ang * 2);

          if (!reduced) {
            var nxDir = dx / d;
            var nyDir = dy / d;
            if (inZone) {
              p.vx += (hx - p.x) * 0.007;
              p.vy += (hy - p.y) * 0.007;

              var crestR = R * 0.18 + Math.sin(ang * 3 - t * 0.016) * 18;
              var zoneFade = 1 - d / zoneLimit;
              var radialForce = (crestR - d) * 0.016 * zoneFade * activeBoost + waveCrest * 0.4 * zoneFade;
              p.vx += nxDir * radialForce - nyDir * 0.14 * zoneFade;
              p.vy += nyDir * radialForce + nxDir * 0.14 * zoneFade;

              if (tracking) {
                var wake = zoneFade * 0.055;
                p.vx += pointer.vx * wake;
                p.vy += pointer.vy * wake;
              }
              if (d < 3) {
                var pushOut = (1 - d / 3) * 0.05;
                p.vx += nxDir * pushOut;
                p.vy += nyDir * pushOut;
              }
            } else {
              p.vx += (hx - p.x) * 0.015 + tCos;
              p.vy += (hy - p.y) * 0.015 + tSin;
            }

            p.vx *= 0.89;
            p.vy *= 0.89;
            p.x += p.vx;
            p.y += p.vy;
          }

          if (p.y < 14) { continue; }
          var topFade = p.y < 36 ? (p.y - 14) / 22 : 1;

          var intensity = band > 1 ? 1 : band;
          var speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
          var len = 2.8 + intensity * (p.dashLen - 2.8 + waveCrest * 3.8) + Math.min(3.5, speed * 0.35);
          len = len < 2.4 ? 2.4 : (len > 18.0 ? 18.0 : len);
          var thick = 2.0 + intensity * (p.thick - 2.0);
          var alpha = (dark ? 0.22 : (subtle ? 0.14 : 0.21))
            + intensity * (dark ? 0.70 : (subtle ? 0.40 : 0.74))
            + (waveCrest > 0 ? waveCrest : 0) * intensity * (subtle ? 0.06 : 0.15);
          var maxA = subtle ? 0.56 : 0.96;
          alpha = (alpha > maxA ? maxA : alpha) * topFade;
          if (alpha <= 0.025) { continue; }

          var colorSlot = Math.floor((((ang + Math.PI) / TWO_PI) * palette.length + t * 0.004 + p.colorOffset * 0.15) % palette.length);
          if (colorSlot < 0) { colorSlot += palette.length; }

          var rot = speed > 0.35
            ? Math.atan2(p.vy, p.vx)
            : (intensity > 0.25 ? ang + Math.sin(t * 0.02 + p.phase) * 0.25 : p.baseAngle + t * 0.006);
          var cr = Math.cos(rot) * dpr;
          var sr = Math.sin(rot) * dpr;

          ctx.setTransform(cr, sr, -sr, cr, p.x * dpr, p.y * dpr);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = palette[colorSlot];
          ctx.fillRect(-len * 0.5, -thick * 0.5, len, thick);
        }

        t += 1;
        if (!reduced && inView && !document.hidden) {
          rafId = window.requestAnimationFrame(draw);
        }
      };

      var startLoop = function () {
        if (!disabled && !rafId && inView && !document.hidden) {
          if (bufferReleased || canvas.width <= 1) { resize(); }
          lastDrawMs = 0;
          rafId = window.requestAnimationFrame(draw);
        }
      };
      var stopLoop = function () {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      if (reduced) {
        draw();
      } else {
        if ('IntersectionObserver' in window) {
          var cObs = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
              inView = entry.isIntersecting;
              if (inView) {
                rectDirty = true;
                startLoop();
              } else {
                stopLoop();
                releaseBuffer();
              }
            });
          }, { rootMargin: '120px 0px' });
          cObs.observe(canvas);
        }
        document.addEventListener('visibilitychange', function () {
          if (document.hidden) { stopLoop(); releaseBuffer(); } else if (inView) { startLoop(); }
        });
        window.addEventListener('pagehide', function () { stopLoop(); releaseBuffer(); }, { passive: true });
        if (inView) { startLoop(); }
      }
    });
  }

  // 3. Guaranteed scroll reveal + Slide-dot rail indicator (rAF-throttled; auto-unsubscribes once all reveals complete)
  var reveals = document.querySelectorAll('.reveal');
  if (reveals.length) {
    var pendingReveals = reveals.length;
    var revealRaf = 0;

    var markRevealed = function (el) {
      if (el.classList.contains('is-visible')) { return; }
      el.classList.add('is-visible');
      pendingReveals -= 1;
      if (pendingReveals <= 0) {
        window.removeEventListener('scroll', scheduleRevealCheck);
      }
    };

    var revealVisibleNow = function () {
      revealRaf = 0;
      if (pendingReveals <= 0) { return; }
      var vh = window.innerHeight || 800;
      for (var ri = 0; ri < reveals.length; ri++) {
        var el = reveals[ri];
        if (el.classList.contains('is-visible')) { continue; }
        var rect = el.getBoundingClientRect();
        if (rect.top < vh * 1.1 && rect.bottom > -40) {
          markRevealed(el);
        }
      }
    };

    var scheduleRevealCheck = function () {
      if (!revealRaf && pendingReveals > 0) {
        revealRaf = window.requestAnimationFrame(revealVisibleNow);
      }
    };

    if (!reduced && 'IntersectionObserver' in window) {
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            markRevealed(entry.target);
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0.02, rootMargin: '80px 0px' });
      Array.prototype.forEach.call(reveals, function (el) { obs.observe(el); });
      revealVisibleNow();
      window.addEventListener('hashchange', function () { window.setTimeout(revealVisibleNow, 50); }, { passive: true });
      window.addEventListener('pageshow', revealVisibleNow, { passive: true });
      if (pendingReveals > 0) {
        window.addEventListener('scroll', scheduleRevealCheck, { passive: true });
      }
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
      var shownRows = [];
      Array.prototype.forEach.call(courseRows, function (row) {
        var lvl = row.getAttribute('data-level') || '';
        var text = (row.textContent || '').toLowerCase();
        var ok = (activeLevel === 'all' || lvl === activeLevel) && (q === '' || text.indexOf(q) !== -1);
        row.hidden = !ok;
        if (ok) {
          shown += 1;
          if (!reduced) {
            row.classList.remove('row-enter');
            shownRows.push(row);
          }
        }
      });
      if (shownRows.length) {
        window.requestAnimationFrame(function () {
          for (var sr = 0; sr < shownRows.length; sr++) {
            shownRows[sr].classList.add('row-enter');
          }
        });
      }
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

  // 7. Page scroll progress, smooth rAF-interpolated scroll morphing & desktop single-slide wheel pacing (optimized GPU-only)
  var scaleEls = document.querySelectorAll('[data-scroll-scale]');
  var progressBar = document.querySelector('.scroll-progress-bar');
  if (scaleEls.length || progressBar) {
    if (reduced || isVeryWeak) {
      Array.prototype.forEach.call(scaleEls, function (el) {
        el.style.setProperty('--scroll-p', '1');
      });
      document.documentElement.style.setProperty('--page-scroll', '0');
    } else {
      var scaleState = Array.prototype.map.call(scaleEls, function (el) {
        return { el: el, mode: el.getAttribute('data-scroll-scale') || 'card', current: -1, target: 1, lastCss: '' };
      });
      var currentRatio = -1;
      var targetRatio = 0;
      var lastRatioCss = '';
      var targetsDirty = true;
      var scaleRaf = 0;

      var computeScrollTargets = function () {
        targetsDirty = false;
        var vh = window.innerHeight || 800;
        var maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
        targetRatio = Math.max(0, Math.min(1, (window.scrollY || window.pageYOffset || 0) / maxScroll));

        for (var i = 0; i < scaleState.length; i++) {
          var item = scaleState[i];
          var rect = item.el.getBoundingClientRect();
          var elCenter = rect.top + rect.height * 0.5;
          var dist = Math.abs(elCenter - vh * 0.5);
          var plateau = item.mode === 'dark' ? vh * 0.08 : vh * 0.05;
          var span = item.mode === 'stage' ? vh * 0.56 : (item.mode === 'dark' ? vh * 0.64 : vh * 0.58);
          var raw = Math.max(0, Math.min(1, 1 - Math.max(0, dist - plateau) / Math.max(200, span)));
          item.target = raw * raw * (3 - 2 * raw);
        }
      };

      var stepScrollScales = function () {
        scaleRaf = 0;
        if (targetsDirty) { computeScrollTargets(); }
        var active = false;
        if (currentRatio < 0) { currentRatio = targetRatio; }
        var dr = targetRatio - currentRatio;
        if (Math.abs(dr) > 0.001) {
          currentRatio += dr * 0.18;
          active = true;
        } else {
          currentRatio = targetRatio;
        }
        var ratioCss = currentRatio.toFixed(4);
        if (ratioCss !== lastRatioCss) {
          lastRatioCss = ratioCss;
          document.documentElement.style.setProperty('--page-scroll', ratioCss);
        }

        for (var i = 0; i < scaleState.length; i++) {
          var item = scaleState[i];
          if (item.current < 0) { item.current = item.target; }
          var dp = item.target - item.current;
          if (Math.abs(dp) > 0.001) {
            item.current += dp * 0.13;
            active = true;
          } else {
            item.current = item.target;
          }
          var nextCss = item.current.toFixed(4);
          if (nextCss !== item.lastCss) {
            item.lastCss = nextCss;
            item.el.style.setProperty('--scroll-p', nextCss);
          }
        }

        if (active || targetsDirty) {
          scaleRaf = window.requestAnimationFrame(stepScrollScales);
        }
      };

      var kickScrollScales = function () {
        targetsDirty = true;
        if (!scaleRaf) {
          scaleRaf = window.requestAnimationFrame(stepScrollScales);
        }
      };
      kickScrollScales();
      window.addEventListener('scroll', kickScrollScales, { passive: true });
      window.addEventListener('resize', kickScrollScales, { passive: true });
    }
  }

  // Smooth single-slide desktop wheel pacing on the landing presentation (native scroll on touch/mobile/very weak PCs)
  if (document.documentElement.classList.contains('snap-page') && !reduced && !isCoarse && !isVeryWeak) {
    var slideNodes = Array.prototype.slice.call(document.querySelectorAll('[data-slide-id]'));
    var footNode = document.querySelector('.foot-editorial');
    if (footNode) { slideNodes.push(footNode); }

    if (slideNodes.length > 1) {
      var tweenRaf = 0;
      var wheelAccum = 0;
      var wheelLastTs = 0;
      var wheelLockUntil = 0;

      var stopSlideTween = function () {
        if (tweenRaf) {
          window.cancelAnimationFrame(tweenRaf);
          tweenRaf = 0;
        }
      };

      var animateScrollTo = function (destY, durationMs) {
        stopSlideTween();
        var root = document.documentElement;
        var prevSnap = root.style.scrollSnapType;
        root.style.scrollSnapType = 'none';
        var startY = window.scrollY || window.pageYOffset || 0;
        var deltaY = destY - startY;
        var startTs = window.performance ? window.performance.now() : Date.now();

        var step = function (now) {
          var ts = typeof now === 'number' ? now : Date.now();
          var u = Math.min(1, (ts - startTs) / durationMs);
          var ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
          window.scrollTo(0, Math.round(startY + deltaY * ease));
          if (u < 1) {
            tweenRaf = window.requestAnimationFrame(step);
          } else {
            tweenRaf = 0;
            root.style.scrollSnapType = prevSnap;
          }
        };
        tweenRaf = window.requestAnimationFrame(step);
      };

      window.addEventListener('pointerdown', stopSlideTween, { passive: true });
      window.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'PageDown' || ev.key === 'PageUp' || ev.key === 'Home' || ev.key === 'End' || ev.key === ' ') {
          stopSlideTween();
        }
      }, { passive: true });

      window.addEventListener('wheel', function (ev) {
        if (window.innerWidth < 900 || ev.ctrlKey || Math.abs(ev.deltaY) < Math.abs(ev.deltaX)) {
          return;
        }
        var tgt = ev.target;
        if (tgt && tgt.closest && tgt.closest('input, textarea, select, dialog')) {
          return;
        }

        var headerH = 64;
        var vh = window.innerHeight || 800;
        var scrollTop = window.scrollY || window.pageYOffset || 0;
        var maxScroll = Math.max(0, document.documentElement.scrollHeight - vh);
        var viewMid = scrollTop + headerH + (vh - headerH) * 0.5;

        var curIdx = 0;
        var curTop = 0;
        var curBottom = vh;
        for (var s = 0; s < slideNodes.length; s++) {
          var r = slideNodes[s].getBoundingClientRect();
          var absTop = scrollTop + r.top;
          var absBot = absTop + r.height;
          if (viewMid >= absTop && viewMid <= absBot) {
            curIdx = s;
            curTop = absTop;
            curBottom = absBot;
            break;
          }
          if (absTop <= scrollTop + headerH + 40) {
            curIdx = s;
            curTop = absTop;
            curBottom = absBot;
          }
        }

        var dir = ev.deltaY > 0 ? 1 : -1;
        var curHeight = curBottom - curTop;
        if (curHeight > vh - headerH + 36) {
          if (dir > 0 && scrollTop + vh < curBottom - 18) { return; }
          if (dir < 0 && scrollTop > curTop - headerH + 18) { return; }
        }

        var nextIdx = Math.max(0, Math.min(slideNodes.length - 1, curIdx + dir));
        if (nextIdx === curIdx) { return; }

        ev.preventDefault();
        var now = window.performance ? window.performance.now() : Date.now();
        if (now < wheelLockUntil) { return; }
        if (now - wheelLastTs > 220) { wheelAccum = 0; }
        wheelLastTs = now;
        wheelAccum += ev.deltaY;
        if (Math.abs(wheelAccum) < 28) { return; }

        wheelAccum = 0;
        wheelLockUntil = now + 640;

        var nextNode = slideNodes[nextIdx];
        var nextRect = nextNode.getBoundingClientRect();
        var rawDest = nextNode.classList.contains('foot-editorial')
          ? Math.max(0, scrollTop + nextRect.bottom - vh)
          : Math.max(0, scrollTop + nextRect.top - headerH);
        var dest = Math.min(maxScroll, rawDest);
        animateScrollTo(dest, 680);
      }, { passive: false });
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

      var clearWmTimer = function () {
        if (wmTimer) { window.clearTimeout(wmTimer); wmTimer = null; }
      };
      var scheduleWm = function (delayMs) {
        clearWmTimer();
        if (!wmVisible || document.hidden) { return; }
        wmTimer = window.setTimeout(runWmLoop, delayMs);
      };

      var runWmLoop = function () {
        if (!wmVisible || document.hidden || wmRunning) { return; }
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
            else if (!wmVisible) { clearWmTimer(); }
          });
        }, { threshold: 0.25 });
        wmObs.observe(wm);
      } else {
        wmVisible = true;
        scheduleWm(600);
      }
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) { clearWmTimer(); }
        else if (wmVisible && !wmRunning) { scheduleWm(600); }
      });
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

  // 11. Interactive member demo video player, admin auto-filter, & quick ticket templates

  var demoPlayer = document.querySelector('[data-demo-player]');
  var lessonBtns = document.querySelectorAll('[data-lesson-btn]');
  if (demoPlayer) {
    var canvas = demoPlayer.querySelector('.demo-video-canvas');
    var playBtn = demoPlayer.querySelector('[data-player-play]');
    var overlayBtn = demoPlayer.querySelector('[data-player-toggle]');
    var restartBtn = demoPlayer.querySelector('[data-player-restart]');
    var fsBtn = demoPlayer.querySelector('[data-player-fullscreen]');
    var scrub = demoPlayer.querySelector('[data-player-scrub]');
    var timeEl = demoPlayer.querySelector('[data-player-time]');
    var speedBtn = demoPlayer.querySelector('[data-player-speed]');
    var viewport = demoPlayer.querySelector('[data-player-viewport]');
    var pTitle = document.getElementById('player-title');
    var pDur = document.getElementById('player-duration');
    var pSum = document.getElementById('player-summary');

    var courseName = demoPlayer.getAttribute('data-course') || 'LoopCasts';
    var currentTitle = pTitle ? pTitle.textContent : 'Lesson 01';
    var loopDuration = 30;
    var elapsed = reduced ? 6 : 0;
    var playing = !reduced;
    var speeds = [1, 1.5, 2];
    var speedIdx = 0;
    var accentColors = ['#4285f4', '#34a853', '#8b5cf6', '#f97316'];
    var activeLessonIdx = 0;
    var lastFrameTs = null;
    var playerRaf = 0;

    var fmtSec = function (sec) {
      var s = Math.max(0, Math.floor(sec)) % 60;
      return '0:' + (s < 10 ? '0' : '') + s;
    };

    var syncFsState = function () {
      var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      var inFs = fsEl === demoPlayer;
      demoPlayer.classList.toggle('is-fullscreen', inFs);
      if (fsBtn) {
        fsBtn.setAttribute('aria-label', inFs ? 'Exit fullscreen' : 'Enter fullscreen');
      }
    };

    var setScrubProgress = function (pct) {
      if (!scrub) { return; }
      var clamped = Math.max(0, Math.min(100, pct));
      scrub.style.setProperty('--yt-progress', clamped.toFixed(2) + '%');
    };

    var syncPlayerUI = function () {
      demoPlayer.classList.toggle('is-paused', !playing);
      if (playBtn) {
        playBtn.setAttribute('aria-label', playing ? 'Pause demo preview' : 'Play demo preview');
      }
      if (scrub) {
        var ratio = loopDuration > 0 ? (elapsed / loopDuration) : 0;
        scrub.value = String(Math.round(ratio * 1000));
        setScrubProgress(ratio * 100);
      }
      if (timeEl) {
        timeEl.textContent = fmtSec(elapsed) + ' / 0:' + String(loopDuration);
      }
      if (speedBtn) {
        speedBtn.textContent = speeds[speedIdx] + 'x';
      }
    };

    var pCtx = canvas ? canvas.getContext('2d') : null;
    var cachedBgGrad = null;
    var cachedGradW = 0;
    var cachedGradH = 0;
    var drawDemoFrame = function () {
      if (!pCtx || !canvas) { return; }
      var cw = canvas.width;
      var ch = canvas.height;
      var phase = elapsed * 1.4;
      var accent = accentColors[activeLessonIdx % accentColors.length];

      if (!cachedBgGrad || cachedGradW !== cw || cachedGradH !== ch) {
        cachedBgGrad = pCtx.createRadialGradient(cw * 0.5, ch * 0.42, 40, cw * 0.5, ch * 0.5, cw * 0.62);
        cachedBgGrad.addColorStop(0, '#141923');
        cachedBgGrad.addColorStop(1, '#08090c');
        cachedGradW = cw;
        cachedGradH = ch;
      }
      pCtx.fillStyle = cachedBgGrad;
      pCtx.fillRect(0, 0, cw, ch);

      // Minimalist flowing wave ribbons + 3 glowing nodes
      for (var wave = 0; wave < 2; wave++) {
        pCtx.beginPath();
        pCtx.strokeStyle = wave === 0 ? accent : 'rgba(255,255,255,0.22)';
        pCtx.lineWidth = wave === 0 ? 3.5 : 2;
        for (var wx = 80; wx <= cw - 80; wx += 16) {
          var wy = ch * 0.54 + Math.sin(wx * 0.011 + phase + wave * 1.3) * (34 - wave * 10);
          if (wx === 80) { pCtx.moveTo(wx, wy); } else { pCtx.lineTo(wx, wy); }
        }
        pCtx.stroke();
      }

      for (var n = 0; n < 3; n++) {
        var nx = cw * (0.28 + n * 0.22);
        var ny = ch * 0.54 + Math.sin(nx * 0.011 + phase) * 34;
        var pulse = 10 + 4 * Math.sin(phase * 1.5 - n * 1.2);
        pCtx.fillStyle = accentColors[(activeLessonIdx + n) % accentColors.length];
        pCtx.beginPath();
        pCtx.arc(nx, ny, pulse, 0, Math.PI * 2);
        pCtx.fill();
        pCtx.strokeStyle = '#ffffff';
        pCtx.lineWidth = 2;
        pCtx.stroke();
      }

      // Clean title + minimalist simulation caption
      pCtx.fillStyle = 'rgba(255,255,255,0.58)';
      pCtx.font = '600 15px system-ui, sans-serif';
      pCtx.fillText(courseName.toUpperCase(), 48, 86);
      pCtx.fillStyle = '#ffffff';
      pCtx.font = '700 30px system-ui, sans-serif';
      pCtx.fillText(currentTitle.slice(0, 44), 48, 126);
    };

    var ytBar = demoPlayer.querySelector('[data-player-controls]');
    if (ytBar) {
      ytBar.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }

    var stopPlayerLoop = function () {
      if (playerRaf) {
        window.cancelAnimationFrame(playerRaf);
        playerRaf = 0;
      }
      lastFrameTs = null;
    };

    var playerMinFrameMs = isLowPower ? 50 : 32;
    var tickPlayer = function (ts) {
      playerRaf = 0;
      if (!playing || document.hidden) {
        lastFrameTs = null;
        return;
      }
      if (lastFrameTs !== null && (ts - lastFrameTs) < playerMinFrameMs) {
        playerRaf = window.requestAnimationFrame(tickPlayer);
        return;
      }
      if (lastFrameTs === null) { lastFrameTs = ts; }
      var dt = Math.min(0.1, (ts - lastFrameTs) / 1000);
      lastFrameTs = ts;
      elapsed = (elapsed + dt * speeds[speedIdx]) % loopDuration;
      syncPlayerUI();
      drawDemoFrame();
      playerRaf = window.requestAnimationFrame(tickPlayer);
    };

    var startPlayerLoop = function () {
      drawDemoFrame();
      if (playing && !document.hidden && !playerRaf) {
        lastFrameTs = null;
        playerRaf = window.requestAnimationFrame(tickPlayer);
      }
    };

    var togglePlay = function () {
      playing = !playing;
      syncPlayerUI();
      if (playing) { startPlayerLoop(); } else { stopPlayerLoop(); drawDemoFrame(); }
    };

    if (playBtn) { playBtn.addEventListener('click', togglePlay); }
    if (overlayBtn) {
      overlayBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        togglePlay();
      });
    }
    if (viewport) { viewport.addEventListener('click', togglePlay); }
    if (restartBtn) {
      restartBtn.addEventListener('click', function () {
        elapsed = 0;
        playing = true;
        syncPlayerUI();
        startPlayerLoop();
      });
    }
    if (scrub) {
      scrub.addEventListener('input', function () {
        var pct = Number(scrub.value) / 10;
        setScrubProgress(pct);
        elapsed = (pct / 100) * loopDuration;
        syncPlayerUI();
        drawDemoFrame();
      });
    }
    if (speedBtn) {
      speedBtn.addEventListener('click', function () {
        speedIdx = (speedIdx + 1) % speeds.length;
        syncPlayerUI();
        drawDemoFrame();
      });
    }
    if (fsBtn) {
      fsBtn.addEventListener('click', function () {
        var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        if (fsEl) {
          if (document.exitFullscreen) { document.exitFullscreen(); }
          else if (document.webkitExitFullscreen) { document.webkitExitFullscreen(); }
        } else {
          if (demoPlayer.requestFullscreen) { demoPlayer.requestFullscreen(); }
          else if (demoPlayer.webkitRequestFullscreen) { demoPlayer.webkitRequestFullscreen(); }
        }
      });
      document.addEventListener('fullscreenchange', syncFsState);
      document.addEventListener('webkitfullscreenchange', syncFsState);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stopPlayerLoop(); } else if (playing) { startPlayerLoop(); }
    });
    window.addEventListener('pagehide', stopPlayerLoop, { passive: true });

    Array.prototype.forEach.call(lessonBtns, function (btn, idx) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(lessonBtns, function (b) { b.classList.toggle('is-active', b === btn); });
        activeLessonIdx = idx;
        currentTitle = btn.getAttribute('data-lesson-title') || '';
        if (pTitle) { pTitle.textContent = currentTitle; }
        if (pDur) { pDur.textContent = btn.getAttribute('data-lesson-duration') || ''; }
        if (pSum) { pSum.textContent = btn.getAttribute('data-lesson-summary') || ''; }
        elapsed = 0;
        playing = true;
        syncPlayerUI();
        startPlayerLoop();
      });
    });

    syncPlayerUI();
    syncFsState();
    startPlayerLoop();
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

  var kbBoard = document.querySelector('[data-kanban-board]');
  if (kbBoard) {
    var kbForm = document.getElementById('kanban-move-form');
    var kbTicketInput = document.getElementById('kb-ticket-id');
    var kbTargetInput = document.getElementById('kb-target-status');
    var draggedId = '';

    kbBoard.addEventListener('dragstart', function (ev) {
      var card = ev.target && ev.target.closest ? ev.target.closest('[data-kanban-card]') : null;
      if (!card) { return; }
      draggedId = card.getAttribute('data-ticket-id') || '';
      card.classList.add('is-dragging');
      if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', draggedId);
      }
    });

    kbBoard.addEventListener('dragend', function (ev) {
      var card = ev.target && ev.target.closest ? ev.target.closest('[data-kanban-card]') : null;
      if (card) { card.classList.remove('is-dragging'); }
      Array.prototype.forEach.call(kbBoard.querySelectorAll('[data-kanban-col]'), function (col) {
        col.classList.remove('is-over');
      });
    });

    Array.prototype.forEach.call(kbBoard.querySelectorAll('[data-kanban-col]'), function (col) {
      col.addEventListener('dragover', function (ev) {
        ev.preventDefault();
        if (ev.dataTransfer) { ev.dataTransfer.dropEffect = 'move'; }
        col.classList.add('is-over');
      });
      col.addEventListener('dragleave', function () {
        col.classList.remove('is-over');
      });
      col.addEventListener('drop', function (ev) {
        ev.preventDefault();
        col.classList.remove('is-over');
        var tid = draggedId || (ev.dataTransfer ? ev.dataTransfer.getData('text/plain') : '');
        var targetStatus = col.getAttribute('data-kanban-status') || '';
        if (tid && targetStatus && kbForm && kbTicketInput && kbTargetInput) {
          kbTicketInput.value = tid;
          kbTargetInput.value = targetStatus;
          kbForm.submit();
        }
      });
    });
  }

  var finForm = document.querySelector('form[data-ajax-finance]');
  if (finForm && window.fetch) {
    var finOut = document.getElementById('finance-result');
    var finBtn = finForm.querySelector('[data-finance-submit]');
    finForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!finOut) { finForm.submit(); return; }
      var origLabel = finBtn ? finBtn.textContent : 'Ask Finance AI';
      if (finBtn) { finBtn.disabled = true; finBtn.textContent = 'Asking Finance AI…'; }
      var fd = new window.FormData(finForm);
      if (!fd.get('action')) { fd.set('action', 'ask_finance'); }
      window.fetch('/admin/kanban.php', {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        body: fd
      }).then(function (resp) {
        return resp.json();
      }).then(function (data) {
        finOut.textContent = '';
        if (!data || !data.ok) {
          var errP = document.createElement('p');
          errP.className = 'notice notice-error';
          errP.setAttribute('role', 'alert');
          errP.textContent = (data && data.error) ? data.error : 'Finance query failed.';
          finOut.appendChild(errP);
          return;
        }
        var box = document.createElement('div');
        box.className = 'summary';
        var head = document.createElement('div');
        head.className = 'split-head';
        var h3 = document.createElement('h3');
        h3.textContent = 'Finance assistant answer';
        var badge = document.createElement('span');
        badge.className = 'badge badge-neutral';
        badge.textContent = 'Via ' + (data.provider || 'AI');
        head.appendChild(h3);
        head.appendChild(badge);
        var bodyDiv = document.createElement('div');
        bodyDiv.className = 'ticket-body';
        bodyDiv.textContent = data.answer || '';
        box.appendChild(head);
        box.appendChild(bodyDiv);
        finOut.appendChild(box);
      }).catch(function () {
        finOut.textContent = '';
        var errP = document.createElement('p');
        errP.className = 'notice notice-error';
        errP.textContent = 'Network error while querying Finance AI.';
        finOut.appendChild(errP);
      }).finally(function () {
        if (finBtn) { finBtn.disabled = false; finBtn.textContent = origLabel; }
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
      askConfirm(msg, form.getAttribute('data-confirm-danger') === '1', form, ev.submitter || null);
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
