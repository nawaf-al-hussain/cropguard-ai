/* ============================================================
   CROPGUARD_AI — motion system (anime.js v3)
   ============================================================ */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(pointer: fine)').matches;
  const hasAnime = typeof window.anime === 'function';

  /* ---------- hero title: split letters ---------- */
  const title = document.getElementById('heroTitle');
  if (title) {
    const raw = title.textContent.trim();
    const n = raw.length;
    title.textContent = '';
    let word = document.createElement('span');
    word.className = 'word';
    raw.split('').forEach(function (ch, i) {
      if (ch === ' ') {
        title.appendChild(word);
        word = document.createElement('span');
        word.className = 'word';
        word.appendChild(Object.assign(document.createElement('span'),
          { className: 'ch sp', textContent: '\u00A0' }));
        return;
      }
      const s = document.createElement('span');
      s.className = 'ch' + (i >= n - 2 ? ' acc' : '');
      s.textContent = ch;
      word.appendChild(s);
    });
    title.appendChild(word);
    if (hasAnime && !reduced) {
      window.anime({
        targets: '#heroTitle .ch',
        translateY: [60, 0],
        opacity: [0, 1],
        easing: 'easeOutExpo',
        duration: 900,
        delay: window.anime.stagger(28, { start: 150 })
      });
    } else {
      title.querySelectorAll('.ch').forEach(function (s) {
        s.style.opacity = 1; s.style.transform = 'none';
      });
    }
  }

  /* ---------- boot log ---------- */
  const bootlog = document.getElementById('bootlog');
  if (bootlog) {
    const lines = [
      '$ BOOT OK — esp32_wroom_32 @ 240 MHz',
      '$ SERVO RAIL 5.0 V — UBEC OK',
      '$ MODULE DOCKED — [ID 0x02] SPRAYER',
      '$ AI LINK — LAPTOP RTT 12 ms',
      '$ CAM STREAM — 640×480 @ 20 fps',
      '$ GATE CHECK — 8/10 TRIALS LOGGED',
      '$ READY — AWAITING OPERATOR'
    ];
    let li = 0;
    const cursor = '<span class="cursor">▊</span>';
    setInterval(function () {
      if (!hasAnime || reduced) { bootlog.innerHTML = lines[li] + cursor; li = (li + 1) % lines.length; return; }
      window.anime({
        targets: bootlog, opacity: [1, 0], duration: 180, easing: 'linear',
        complete: function () {
          li = (li + 1) % lines.length;
          bootlog.innerHTML = lines[li] + cursor;
          window.anime({ targets: bootlog, opacity: [0, 1], duration: 220, easing: 'linear' });
        }
      });
    }, 2400);
    /* tool docked in the 3D stage → reflect it in the terminal line */
    window.addEventListener('cropguard:dock', function (ev) {
      const map = { gripper: '0x01 · GRIPPER', sprayer: '0x02 · SPRAYER', weeder: '0x03 · WEEDER', seeder: '0x04 · SEEDER' };
      lines[2] = '$ MODULE DOCKED — [ID ' + (map[ev.detail.tool] || '0x??') + ']';
      li = 1;   // next cycle lands on the dock line
    });
  }

  /* ---------- nav + scroll progress ---------- */
  const nav = document.querySelector('.nav');
  const progress = document.querySelector('.scroll-progress');
  function onScroll() {
    const y = window.scrollY || 0;
    nav.classList.toggle('scrolled', y > 40);
    const h = document.documentElement.scrollHeight - window.innerHeight;
    if (progress) progress.style.transform = 'scaleX(' + (h > 0 ? y / h : 0) + ')';
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- counters ---------- */
  function runCounter(el) {
    if (el.dataset.done) return;
    el.dataset.done = '1';
    const end = parseFloat(el.dataset.count) || 0;
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    if (!hasAnime || reduced) {
      el.textContent = prefix + end.toLocaleString('en-US') + suffix;
      return;
    }
    const obj = { v: 0 };
    window.anime({
      targets: obj,
      v: end,
      duration: 1600,
      easing: 'easeOutExpo',
      update: function () {
        el.textContent = prefix + Math.round(obj.v).toLocaleString('en-US') + suffix;
      }
    });
  }

  /* ---------- reveal system ---------- */
  function fireGroup(el) {
    if (!hasAnime || reduced) {
      el.style.opacity = 1; el.style.transform = 'none';
      if (el.hasAttribute('data-reveal-group')) {
        el.querySelectorAll(':scope > *').forEach(function (c) { c.style.opacity = 1; c.style.transform = 'none'; });
      }
      el.querySelectorAll('[data-count]').forEach(runCounter);
      return;
    }
    if (el.hasAttribute('data-reveal-group')) {
      window.anime({
        targets: el.children,
        translateY: [26, 0], opacity: [0, 1],
        easing: 'easeOutExpo', duration: 850,
        delay: window.anime.stagger(90)
      });
    } else {
      window.anime({
        targets: el,
        translateY: [26, 0], opacity: [0, 1],
        easing: 'easeOutExpo', duration: 850
      });
    }
    el.querySelectorAll('[data-count]').forEach(runCounter);
  }

  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      fireGroup(e.target);
      io.unobserve(e.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('[data-reveal], [data-reveal-group]').forEach(function (el) { io.observe(el); });

  /* ---------- architecture SVG ---------- */
  const archIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      archIO.unobserve(e.target);
      const paths = e.target.querySelectorAll('.an-links .lk');
      if (!hasAnime || reduced) return;
      window.anime({
        targets: paths,
        strokeDashoffset: [window.anime.setDashoffset, 0],
        easing: 'easeInOutSine',
        duration: 1100,
        delay: window.anime.stagger(110),
        complete: function () {
          window.anime({
            targets: e.target.querySelectorAll('.an-links .lk-wifi, .an-links.pwr .lk'),
            strokeDashoffset: [0, -90],
            duration: 4200, loop: true, easing: 'linear'
          });
        }
      });
    });
  }, { threshold: 0.25 });
  const arch = document.querySelector('.arch');
  if (arch) archIO.observe(arch);

  /* ---------- timeline line ---------- */
  const tlIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      tlIO.unobserve(e.target);
      if (hasAnime && !reduced) {
        window.anime({
          targets: '.tl-line', scaleY: [0, 1], opacity: [0, 1],
          easing: 'easeInOutQuart', duration: 1400
        });
      } else if (document.querySelector('.tl-line')) {
        document.querySelector('.tl-line').style.transform = 'none';
      }
    });
  }, { threshold: 0.15 });
  const tl = document.querySelector('.timeline');
  if (tl) tlIO.observe(tl);

  /* ---------- budget bars ---------- */
  const budIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      budIO.unobserve(e.target);
      const fills = e.target.querySelectorAll('.bud-fill');
      fills.forEach(function (f) { f.style.width = '0%'; });
      if (hasAnime && !reduced) {
        window.anime({
          targets: fills,
          width: function (el) { return el.dataset.w + '%'; },
          easing: 'easeOutExpo', duration: 1300,
          delay: window.anime.stagger(90)
        });
      } else {
        fills.forEach(function (f) { f.style.width = f.dataset.w + '%'; });
      }
    });
  }, { threshold: 0.3 });
  const bud = document.querySelector('.budget');
  if (bud) budIO.observe(bud);

  /* ---------- subtle card tilt (desktop only) ---------- */
  if (fine && !reduced && hasAnime) {
    document.querySelectorAll('.part-card, .member').forEach(function (card) {
      card.addEventListener('mousemove', function (ev) {
        const r = card.getBoundingClientRect();
        const dx = (ev.clientX - r.left) / r.width - 0.5;
        const dy = (ev.clientY - r.top) / r.height - 0.5;
        window.anime({
          targets: card, rotateX: -dy * 4, rotateY: dx * 4,
          easing: 'easeOutQuad', duration: 300
        });
      });
      card.addEventListener('mouseleave', function () {
        window.anime({ targets: card, rotateX: 0, rotateY: 0, easing: 'easeOutQuad', duration: 500 });
      });
    });
  }

  /* ---------- explode button ---------- */
  const exBtn = document.getElementById('explodeBtn');
  if (exBtn) {
    let exploded = false;
    const toggle = function () {
      exploded = !exploded;
      exBtn.classList.toggle('active', exploded);
      exBtn.textContent = exploded ? '[ assemble view ]' : '[ explode view ]';
      if (window.__cropguardExplode) window.__cropguardExplode(exploded);
    };
    exBtn.addEventListener('click', toggle);
    exBtn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
    /* docking a new tool reassembles the robot in 3D — sync this button */
    window.addEventListener('cropguard:assemble', function () {
      if (exploded) {
        exploded = false;
        exBtn.classList.remove('active');
        exBtn.textContent = '[ explode view ]';
      }
    });
  }

  /* ---------- pause sheet simulations scrolled out of view ---------- */
  /* every sheet iframe runs its own 3D render loop; sheet.js checks
     __sheetHostVisible each frame and skips all work while it is false.
     Standalone use (opened directly) never sets it, so sheets still animate. */
  document.querySelectorAll('iframe[src*="layout=figure"]').forEach(function (fr) {
    var vis = true;
    var apply = function () {
      try { if (fr.contentWindow) fr.contentWindow.__sheetHostVisible = vis; } catch (e) { /* not ready yet */ }
    };
    /* a lazy iframe that loads while off-screen gets the stored state on load */
    fr.addEventListener('load', function () { setTimeout(apply, 60); });
    new IntersectionObserver(function (entries) {
      vis = entries[0].isIntersecting;
      apply();
    }, { rootMargin: '160px 0px' }).observe(fr);
  });

  /* ---------- gate simulator (illustrative scoring) ---------- */
  const gateRun = document.getElementById('gateRun');
  const gateRows = document.getElementById('gateRows');
  const gateVerdict = document.getElementById('gateVerdict');
  if (gateRun && gateRows && gateVerdict) {
    const PATTERNS = [[3, 7], [2, 9], [4, 7], [1, 8]];   // rotating FAIL positions → always 8/10
    let runIdx = 0, busy = false;
    const rows = gateRows.querySelectorAll('.g-row');
    gateRun.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      gateRun.disabled = true;
      const fails = PATTERNS[runIdx % PATTERNS.length];
      runIdx++;
      let passCount = 0;
      rows.forEach(function (row) {
        const res = row.querySelector('.g-res');
        res.textContent = '—'; res.className = 'g-res';
      });
      gateVerdict.textContent = 'running trial set…';
      gateVerdict.className = 'g-verdict';
      rows.forEach(function (row, i) {
        const isFail = fails.indexOf(i) !== -1;
        setTimeout(function () {
          const res = row.querySelector('.g-res');
          res.textContent = isFail ? 'FAIL' : 'PASS';
          res.className = 'g-res ' + (isFail ? 'fail' : 'pass');
          if (!isFail) passCount++;
          if (hasAnime && !reduced) {
            window.anime({
              targets: res,
              scale: [{ value: 1.35, duration: 130 }, { value: 1, duration: 260 }],
              easing: 'easeOutQuad'
            });
          }
          if (i === rows.length - 1) {
            const done = function () {
              gateVerdict.textContent = passCount + '/10 — FEATURE CONFIRMED (illustrative)';
              gateVerdict.className = 'g-verdict ok';
              gateRun.disabled = false;
              busy = false;
            };
            if (hasAnime && !reduced) {
              const o = { v: 0 };
              gateVerdict.className = 'g-verdict ok';
              window.anime({
                targets: o, v: passCount, duration: 900, easing: 'easeOutExpo',
                update: function () {
                  gateVerdict.textContent = Math.round(o.v) + '/10 — scoring…';
                },
                complete: done
              });
            } else done();
          }
        }, reduced || !hasAnime ? 0 : 340 + i * 300);
      });
    });
  }

  /* ---------- nav scrollspy ---------- */
  const spy = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      document.querySelectorAll('.nav-links a').forEach(function (a) {
        a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id);
      });
    });
  }, { rootMargin: '-40% 0px -55% 0px' });
  document.querySelectorAll('main section[id]').forEach(function (s) { spy.observe(s); });
})();
