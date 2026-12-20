// ════════════════════════════════════════════════════════════
//  CURSOR-REACTIVE BLUE-DASH FIELD (Antigravity-style wake)
// ════════════════════════════════════════════════════════════
(function () {
  const cv = document.getElementById('particleBg');
  const host = cv && cv.parentElement;
  if (!cv || !host) return;
  const ctx = cv.getContext('2d');
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let userEnabled = true;
  try { userEnabled = localStorage.getItem('particlesEnabled') !== '0'; } catch (_) {}

  const DASH_PALETTES = {
    dark:  ['72,116,255', '94,138,255', '54,96,236', '120,158,255'],
    light: ['41,84,232',  '59,102,245', '29,70,214', '82,116,246']
  };

  let W = 0, H = 0, dpr = 1;
  let mx = 0, my = 0, cx = 0, cy = 0;
  let pointerInside = false, lastMoveTs = 0;
  let particles = [];

  function buildParticles() {
    particles = [];
    if (!W || !H) return;
    // Jittered grid so dashes stay evenly distributed across the whole page without clumping
    const step = Math.max(44, Math.min(58, Math.round(Math.sqrt((W * H) / 380))));
    const cols = Math.ceil(W / step) + 1;
    const rows = Math.ceil(H / step) + 1;
    const offX = (W - (cols - 1) * step) * 0.5;
    const offY = (H - (rows - 1) * step) * 0.5;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const hx = offX + c * step + (Math.random() - 0.5) * step * 0.78;
        const hy = offY + r * step + (Math.random() - 0.5) * step * 0.78;
        particles.push({
          hx, hy,
          x: hx, y: hy,
          vx: 0, vy: 0,
          phase: Math.random() * Math.PI * 2,
          driftFreq: 0.35 + Math.random() * 0.45,
          driftAmp: 5 + Math.random() * 8,
          baseLen: 2.2 + Math.random() * 2.4,
          thick: 1.4 + Math.random() * 0.9,
          baseAlpha: 0.16 + Math.random() * 0.28,
          ci: Math.floor(Math.random() * 4)
        });
      }
    }
  }

  function resizeBg() {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const prevW = W, prevH = H;
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!prevW || Math.abs(W - prevW) > 60 || Math.abs(H - prevH) > 60) {
      if (!prevW) { cx = mx = W * 0.52; cy = my = H * 0.46; }
      buildParticles();
      if (reduce) drawFrame(0, true);
    }
  }

  window.addEventListener('pointermove', e => {
    const r = host.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      mx = e.clientX - r.left;
      my = e.clientY - r.top;
      pointerInside = true;
      lastMoveTs = performance.now();
    } else {
      pointerInside = false;
    }
  }, { passive: true });
  window.addEventListener('mouseleave', () => { pointerInside = false; });

  if (window.ResizeObserver) new ResizeObserver(resizeBg).observe(host);
  window.addEventListener('resize', resizeBg);
  resizeBg();

  function drawFrame(now, staticMode) {
    if (!W || !H) return;
    const t = now * 0.001;

    // Smooth cursor position; particles stay anchored to their own grid homes
    cx += (mx - cx) * (staticMode ? 1 : 0.14);
    cy += (my - cy) * (staticMode ? 1 : 0.14);

    // Wide, slow-breathing ambient wave center (independent of cursor so dots never stick to cursor)
    const waveX = W * 0.62 + Math.cos(t * 0.22) * W * 0.10;
    const waveY = H * 0.48 + Math.sin(t * 0.18) * H * 0.09;
    const waveR = Math.min(W, H) * 0.44;
    const waveBand = Math.min(W, H) * 0.24;

    const cursorActive = !staticMode && pointerInside && (now - lastMoveTs < 5000);
    const repelR = Math.max(170, Math.min(240, Math.min(W, H) * 0.28));
    const wakeR = repelR * 1.65;

    ctx.clearRect(0, 0, W, H);
    const light = currentTheme === 'light';
    const pal = DASH_PALETTES[light ? 'light' : 'dark'];
    const alphaScale = light ? 0.72 : 1.0;

    ctx.lineCap = 'round';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      // Gentle ambient breathing around each particle's home position
      const ax = staticMode ? 0 : Math.cos(t * p.driftFreq + p.phase) * p.driftAmp;
      const ay = staticMode ? 0 : Math.sin(t * p.driftFreq * 0.85 + p.phase * 1.3) * p.driftAmp;
      let tx = p.hx + ax;
      let ty = p.hy + ay;

      // Soft bounded cursor repulsion: parts nearby dashes gently without dragging them along
      let wakeBoost = 0, cursorFade = 1, cursorAng = 0, cursorBlend = 0;
      if (cursorActive) {
        const dx = tx - cx, dy = ty - cy;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < repelR) {
          const u = 1 - dist / repelR;
          const push = u * u * 64; // bounded outward push — never clumps into a tight ring
          tx += (dx / dist) * push;
          ty += (dy / dist) * push;
          cursorFade = dist < repelR * 0.52 ? Math.max(0.08, dist / (repelR * 0.52)) : 1;
          cursorAng = Math.atan2(dy, dx);
          cursorBlend = u * 0.65;
        } else if (dist < wakeR) {
          const w = 1 - (dist - repelR) / (wakeR - repelR);
          wakeBoost = w * 0.28;
          cursorAng = Math.atan2(dy, dx);
          cursorBlend = w * 0.35;
        }
      }

      if (staticMode) {
        p.x = tx; p.y = ty;
      } else {
        p.vx = (p.vx + (tx - p.x) * 0.08) * 0.76;
        p.vy = (p.vy + (ty - p.y) * 0.08) * 0.76;
        p.x += p.vx;
        p.y += p.vy;
      }

      // Broad cosmic wave band across the screen (gives the signature sweeping bright-blue dashes)
      const wx = p.x - waveX, wy = p.y - waveY;
      const wd = Math.hypot(wx, wy) || 1;
      const wAng = Math.atan2(wy, wx);
      const waveWarp = Math.sin(wAng * 2 + t * 0.4 + p.phase * 0.2) * 38;
      const bandDist = Math.abs((wd + waveWarp) - waveR);
      const bandFactor = Math.max(0, 1 - bandDist / waveBand);
      const bandSmooth = bandFactor * bandFactor * (3 - 2 * bandFactor);

      // Dash orientation follows the broad radial flow, smoothly tilted near cursor wake
      const flowAng = wAng + Math.sin(t * 0.3 + p.phase) * 0.22;
      let ang = flowAng;
      if (cursorBlend > 0) {
        let diff = cursorAng - flowAng;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ang = flowAng + diff * cursorBlend;
      }

      const len = p.baseLen + bandSmooth * 2.8 + wakeBoost * 3.0;
      const alpha = Math.min(0.92, (p.baseAlpha + bandSmooth * 0.48 + wakeBoost) * cursorFade) * alphaScale;
      if (alpha <= 0.02) continue;

      const half = len * 0.5;
      const cos = Math.cos(ang), sin = Math.sin(ang);

      ctx.strokeStyle = 'rgba(' + pal[p.ci] + ',' + alpha.toFixed(3) + ')';
      ctx.lineWidth = p.thick + bandSmooth * 0.45;
      ctx.beginPath();
      ctx.moveTo(p.x - cos * half, p.y - sin * half);
      ctx.lineTo(p.x + cos * half, p.y + sin * half);
      ctx.stroke();
    }
  }

  window._particleBg = {
    isEnabled() { return userEnabled && !reduce; },
    setEnabled(on) {
      userEnabled = !!on;
      try { localStorage.setItem('particlesEnabled', userEnabled ? '1' : '0'); } catch (_) {}
      cv.style.display = userEnabled ? '' : 'none';
      if (userEnabled) drawFrame(performance.now(), reduce);
    },
    sync() { if (userEnabled && reduce) drawFrame(performance.now(), true); }
  };

  cv.style.display = userEnabled ? '' : 'none';
  if (userEnabled && reduce) drawFrame(performance.now(), true);

  if (!reduce) {
    (function tick(now) {
      requestAnimationFrame(tick);
      if (!userEnabled || document.hidden || (typeof currentPage !== 'undefined' && currentPage === 'lab')) return;
      drawFrame(now, false);
    })(performance.now());
  }
})();
