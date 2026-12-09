// HERO 3D — mobile version: pre-rendered image sequence instead of three.js.
// Phones choked on the live WebGL bust (menu and scroll lagged), so here the same
// "Estúdio ↔ Cromo" animation plays from 40 transparent frames rendered offline
// (site2026-extras/video-hero, ?format=seq). Frames go left→right while the chrome
// wave rises; played back in reverse the head turns back and the wave flows down.
const CFG = {
  dir: 'assets/img/hero-seq/',
  frames: 40,
  fps: 18,
  holdStudio: 0.25,  // s paused on the first frame (studio) — the eased turn already slows into it
  holdChrome: 0.15,  // s paused on the last frame (chrome)
  frameW: 560, frameH: 672,
  winH: 1.8,         // world units covered by the frame height (bust is 1.6 tall)
  scale: 1.2,        // must match hero3d.js
};

const host = document.getElementById('hero-model');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIS = 2 * Math.tan(15 * Math.PI / 180);

// same framing as hero3d.js (portrait branch) so it sits exactly where the 3D / placeholder sits
function framing(w, h) {
  const portrait = innerWidth <= 875 || (innerWidth <= 1080 && innerHeight > innerWidth);
  const fitH = (portrait ? 2.9 : 1.95) / VIS;
  const fitW = (portrait ? 1.9 : 1.45) / (VIS * (w / h));
  const z = Math.max(fitH, fitW) / CFG.scale;
  return { px: h / (VIS * z), camY: portrait ? -.55 : .14 };
}

if (host) {
  const ph = host.querySelector('.hero-3d-ph');
  const cv = document.createElement('canvas');
  cv.className = 'hero-seq';
  cv.width = CFG.frameW; cv.height = CFG.frameH;
  cv.setAttribute('aria-hidden', 'true');
  host.appendChild(cv);
  const ctx = cv.getContext('2d');

  let px = 0, cy = 0, fadeP = 0;
  const size = { w: 0, h: 0 };
  function place() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    // ignore the URL bar showing/hiding (small height-only changes) — no jumps mid-scroll
    if (size.w === w && Math.abs(h - size.h) < size.h * .2) return;
    size.w = w; size.h = h;
    const f = framing(w, h);
    px = f.px; cy = h / 2 + f.camY * px;
    if (ph) { ph.style.height = (1.6 * px) + 'px'; ph.style.top = cy + 'px'; }
    cv.style.height = (CFG.winH * px) + 'px';
    cv.style.width = (CFG.winH * px * CFG.frameW / CFG.frameH) + 'px';
    cv.style.top = cy + 'px';
    applyFade();
  }
  // scroll: rise, shrink and fade out quickly, then stop drawing
  function applyFade() {
    cv.style.transform = `translate(-50%, calc(-50% - ${(fadeP * .25 * px).toFixed(1)}px)) scale(${(1 - fadeP * .12).toFixed(3)})`;
    host.style.opacity = String(.9 * (1 - fadeP));
    host.style.visibility = fadeP >= 1 ? 'hidden' : '';
  }
  addEventListener('scroll', () => { fadeP = Math.min(1, Math.max(0, scrollY / (innerHeight * .45))); applyFade(); }, { passive: true });
  new ResizeObserver(place).observe(host);
  place();

  const imgs = [];
  let shown = -1;
  const draw = i => { if (i === shown || !imgs[i] || !imgs[i].ok) return; ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(imgs[i], 0, 0, cv.width, cv.height); shown = i; };

  function load(i) {
    const im = new Image();
    im.decoding = 'async';
    im.src = `${CFG.dir}b${String(i).padStart(2, '0')}.webp`;
    imgs[i] = im;
    return im.decode().then(() => { im.ok = true; }, () => {});
  }

  async function start() {
    await load(0);
    if (!imgs[0].ok) { host.classList.add('no-3d'); return; }
    draw(0);
    host.classList.add('is-3d-ready');
    if (reduceMotion) return;
    await Promise.all(Array.from({ length: CFG.frames - 1 }, (_, k) => load(k + 1)));

    // ping-pong: hold studio → forward (wave up) → hold chrome → backward (wave down)
    const fwd = CFG.frames / CFG.fps, cycle = CFG.holdStudio + fwd + CFG.holdChrome + fwd;
    let t = 0, last = performance.now();
    function tick(now) {
      const dt = Math.min((now - last) / 1000, .1); last = now;
      const visible = fadeP < 1 && !document.hidden;
      if (visible) {
        t = (t + dt) % cycle;
        let i;
        if (t < CFG.holdStudio) i = 0;
        else if (t < CFG.holdStudio + fwd) i = Math.floor((t - CFG.holdStudio) * CFG.fps);
        else if (t < CFG.holdStudio + fwd + CFG.holdChrome) i = CFG.frames - 1;
        else i = CFG.frames - 1 - Math.floor((t - CFG.holdStudio - fwd - CFG.holdChrome) * CFG.fps);
        draw(Math.max(0, Math.min(CFG.frames - 1, i)));
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
}
