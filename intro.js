/* =====================================================================
   INTRO.JS: the opening animation
   What happens (about 2.6 seconds):
     1. The whole screen is covered in flickering ASCII characters.
     2. The characters dissolve away, cell by cell, revealing the hero underneath.
   Click, tap, or press any key to skip. It's skipped automatically if the
   person has "reduce motion" turned on. To remove the animation completely,
   delete the <canvas id="intro"> and the intro.js <script> line from index.html.
   ===================================================================== */

(function () {
  const cvs = document.getElementById('intro');   // the full-screen canvas that covers the page
  if (!cvs) return;

  // Respect "reduce motion" settings: no animation, just show the page
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { cvs.remove(); return; }

  const ctx = cvs.getContext('2d');
  const layer = document.createElement('canvas');   // a hidden canvas where each frame's characters are drawn
  const lctx = layer.getContext('2d');

  // ---- Settings you can change ----
  const BG = '#0a0814';                  // the background color (same as the hero's)
  const SCRAMBLE = ['.', '-', ':', '+', '=', '#', '#', '%', '/', '\\', '*', '<', '>', '0', '1', '?'];  // flickering characters
  const COLORS = ['#522D60', '#80426E', '#80426E', '#F2A67B', '#FFD38B'];   // colors the characters flicker through
  const DISSOLVE_START = 1500;           // ms: how long it flickers before the dissolve begins
  const DISSOLVE_LEN = 1100;             // ms: how long the dissolve takes
  const END = DISSOLVE_START + DISSOLVE_LEN + 100;   // ms: when the animation is finished

  let W, H, dpr, cw, chh, cols, rows, cells;
  let t0 = null, lastRender = -999, done = false;

  // Work out the grid and give every cell its own dissolve time
  function layout() {
    dpr = window.devicePixelRatio || 1;
    W = window.innerWidth; H = window.innerHeight;
    cvs.width = layer.width = Math.round(W * dpr);        // sharp on retina screens
    cvs.height = layer.height = Math.round(H * dpr);
    cw = W < 700 ? 14 : 18;                               // cell width (smaller on phones)
    chh = cw * 1.5;                                       // cell height
    cols = Math.ceil(W / cw);
    rows = Math.ceil(H / chh);
    cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // how far this cell is from the center of the screen (0 = center, 1 = corner)
        const dist = Math.hypot((c + 0.5) / cols - 0.5, (r + 0.5) / rows - 0.5) / 0.71;
        // when this cell disappears: mostly random, with a slight pull so the
        // center clears a little before the corners
        cells.push({ gone: DISSOLVE_START + (0.7 * Math.random() + 0.3 * dist) * DISSOLVE_LEN });
      }
    }
  }

  // Draw every character onto the hidden canvas (this runs about 12 times a second)
  function renderLayer(t) {
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.globalAlpha = 1;
    lctx.fillStyle = BG;
    lctx.fillRect(0, 0, W, H);                            // solid background first
    lctx.font = 'bold ' + (chh * 0.9) + 'px "Helvetica Neue", Helvetica, Arial, sans-serif';
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.globalAlpha = 0.85;                              // slightly see-through so it feels softer
    for (let i = 0; i < cells.length; i++) {
      if (t >= cells[i].gone) continue;                   // dissolved: draw nothing
      lctx.fillStyle = COLORS[(Math.random() * COLORS.length) | 0];                 // a random color...
      const ch = SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0];                   // ...and a random character
      lctx.fillText(ch, ((i % cols) + 0.5) * cw, (Math.floor(i / cols) + 0.5) * chh);
    }
  }

  // Runs every frame: show the hidden canvas, then punch see-through holes for dissolved cells
  function frame(now) {
    if (done) return;
    if (t0 === null) t0 = now;
    const t = now - t0;
    if (t - lastRender > 80) { renderLayer(t); lastRender = t; }   // re-draw the characters every 80ms (the flicker speed)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    ctx.drawImage(layer, 0, 0);
    cvs.style.background = 'transparent';                 // now that we draw our own background, drop the CSS one
    if (t > DISSOLVE_START) {
      for (let i = 0; i < cells.length; i++) {
        if (t >= cells[i].gone) {                         // clearRect makes a transparent hole, revealing the hero
          ctx.clearRect((i % cols) * cw * dpr, Math.floor(i / cols) * chh * dpr, cw * dpr + 1, chh * dpr + 1);
        }
      }
    }
    if (t >= END) finish(false); else requestAnimationFrame(frame);
  }

  // Remove the overlay. If skipped, fade it out quickly instead of popping away.
  function finish(fast) {
    if (done) return;
    done = true;
    document.body.style.overflow = '';                    // let the page scroll again
    if (fast) {
      cvs.style.transition = 'opacity .35s ease';
      cvs.style.opacity = '0';
      setTimeout(() => cvs.remove(), 400);
    } else {
      cvs.remove();
    }
  }

  // Start. If anything goes wrong, remove the overlay so the page is never stuck behind it.
  try {
    document.body.style.overflow = 'hidden';              // no scrolling during the animation
    layout();
    requestAnimationFrame(frame);
    ['click', 'touchstart', 'keydown'].forEach(ev =>
      window.addEventListener(ev, () => finish(true), { once: true }));   // any tap, click or key skips it
  } catch (e) {
    cvs.remove();
    document.body.style.overflow = '';
  }
})();
