/* =====================================================================
   SCRIPT.JS: how everything moves
   Sections, in order:
     1. The aura (p5.js + noise)
     2. The ASCII word that scrambles and changes
     3. The filter bar and case study cards
     4. The case study pop-up
   ===================================================================== */


/* =====================================================================
   1. THE AURA
   p5.js looks for two special functions: setup() runs once at the start,
   draw() runs over and over (about 60 times a second).
   ===================================================================== */

let t = 0;   // "time": we nudge this a tiny bit every frame, which makes the noise drift

// Your four colors, from darkest to lightest
const PAL = ['#522D60', '#80426E', '#F2A67B', '#FFD38B'];

const hero = document.getElementById('hero');   // the hero section the aura lives in

// true if the person's device is set to reduce animation (we slow/stop motion for them)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Blends smoothly through the palette.
// p = 0 gives the first color, p = 1 gives the last, 0.5 gives something in the middle.
function paletteAt(p) {
  const s = p * (PAL.length - 1);                 // spread p across the gaps between colors
  const k = min(floor(s), PAL.length - 2);        // which two colors are we between?
  return lerpColor(color(PAL[k]), color(PAL[k + 1]), s - k);   // lerpColor = mix two colors
}

// Runs once: make the canvas the same size as the hero and put it inside it
function setup() {
  const c = createCanvas(hero.clientWidth, hero.clientHeight);
  c.parent(hero);
  pixelDensity(1);   // draw at normal resolution, which keeps it smooth on retina screens
  noStroke();        // shapes get no outline, just fill
}

// Runs every frame: redraws the whole aura
function draw() {
  blendMode(BLEND);          // normal drawing, for the background
  background(10, 8, 20);     // wipe the last frame with the dark purple-black

  // Move the "origin" (0,0) to where the aura should be centered.
  // Desktop: right of center. Phone (narrow): centered and low, so the text has room.
  const narrow = width < 700;
  translate(narrow ? width / 2 : width * 0.7, narrow ? height * 0.72 : height * 0.5);

  blendMode(ADD);   // ADD makes overlapping colors add up and glow brighter

  const layers = 36;                    // how many rings are stacked
  const diag = dist(0, 0, width, height);   // the screen's diagonal, so the size scales to any screen
  const base = diag * 0.06;             // radius of the innermost ring

  for (let i = 0; i < layers; i++) {    // one loop per ring, from the inside out
    const r = base + i * (diag * 0.016);          // each ring is a bit bigger than the last
    const wobble = diag * (0.02 + i * 0.002);     // outer rings are allowed to wobble more

    const c = paletteAt(1 - i / (layers - 1));    // inner rings = warm yellow, outer rings = purple
    c.setAlpha(12);                               // very see-through, so layers blend softly
    fill(c);

    // Draw one ring as a many-sided shape
    beginShape();
    for (let a = 0; a < TWO_PI; a += 0.05) {      // walk around the circle (angle a, in radians)
      // noise() gives smooth random numbers between 0 and 1.
      // We feed it cos(a) and sin(a) (a point on a circle) so the ring's end
      // matches up with its start, with no seam. "t" makes it change over time.
      const n = noise(cos(a) + 1 + i * 0.04, sin(a) + 1 + i * 0.04, t);
      const rr = r + map(n, 0, 1, -wobble, wobble);   // push the edge in or out by the noise
      vertex(rr * cos(a), rr * sin(a));               // place a point on the edge
    }
    endShape(CLOSE);
  }

  if (!reduceMotion) t += 0.004;   // advance time. Bigger number = faster drift.
}

// p5 calls this automatically when the window changes size
function windowResized() {
  resizeCanvas(hero.clientWidth, hero.clientHeight);
}


/* =====================================================================
   2. THE ASCII WORD
   How it works:
     a) Draw the word as normal text on a tiny hidden canvas.
     b) Look at every pixel. Where there's ink, pick a character for that spot.
        (The more solid the pixel, the "denser" the character.)
     c) Draw all those characters on the visible canvas, in a grid.
     d) To change words, each character flickers randomly, then locks into place.
   ===================================================================== */

// The words that take turns. Add or remove words here.
const WORDS = ['Nia', 'a designer', 'a creative coder'];

// Characters used while scrambling
const SET = ['.', '-', ':', '+', '=', '#', '#', '%', '/', '\\', '*', '<', '>', '0', '1', '?'];

// Characters used for the settled word, from light (thin edges) to dense (solid middle)
const RAMP = ['.', '-', ':', '+', '=', '/', '\\', '<', '>', '*', '?', '0', '1', '%', '#'];

const asciiEl = document.getElementById('ascii');   // the visible canvas
const actx = asciiEl.getContext('2d');              // "actx" = its drawing tools

// Shared numbers (filled in by layoutAscii):
//   wi    = index of the current word in WORDS
//   cw    = width of one character cell,  chh = height of one cell
//   W, H  = size of the canvas in screen pixels
//   cols, rows = how many characters fit across and down
//   cells = the list of characters (one per grid spot)
//   dpr   = screen sharpness (2 on retina screens)
//   lines = 1, or 2 when a long word has to wrap on a narrow screen
let wi = 0, cw = 5, chh = 8, W = 1, H = 1, cols = 1, rows = 1, cells = [], dpr = 1, lines = 1;

// Step a + b: turn a word into a list of characters (one for each grid spot).
// Spots with no ink get '' (blank).
function targetsFor(word) {
  // make a tiny hidden canvas, one pixel per character cell
  const m = document.createElement('canvas');
  m.width = cols; m.height = rows;
  const g = m.getContext('2d', { willReadFrequently: true });
  // scale so we can draw in real pixel sizes and the letters keep their proportions
  g.setTransform(cols / W, 0, 0, rows / H, 0, 0);

  const lineH = H / lines;                           // height available for each line of text
  const setFont = s => { g.font = 'bold ' + s + 'px Arial, Helvetica, sans-serif'; };
  let size = lineH * 0.85;                           // starting font size
  setFont(size);

  // On narrow screens, a long word splits into two lines at the best space
  let parts = [word];
  if (lines === 2 && g.measureText(word).width > W * 0.98) {
    let best = Infinity;
    for (let k = 0; k < word.length; k++) {
      if (word[k] !== ' ') continue;                 // only break at spaces
      const a = word.slice(0, k), b = word.slice(k + 1);
      const w2 = Math.max(g.measureText(a).width, g.measureText(b).width);
      if (w2 < best) { best = w2; parts = [a, b]; }  // keep the most even split
    }
  }

  // Shrink the font until the widest line fits
  const widest = () => Math.max(...parts.map(p => g.measureText(p).width));
  while (widest() > W * 0.98 && size > 8) { size -= 1; setFont(size); }

  // Draw the word in white. Filling AND outlining it adds a little weight so
  // thin strokes don't break apart.
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineWidth = size * 0.04;
  g.textBaseline = 'middle';
  parts.forEach((p, n) => {
    const y = parts.length === 2 ? lineH * (n + 0.54) : H * 0.54;   // vertical position of each line
    g.fillText(p, size * 0.02, y);
    g.strokeText(p, size * 0.02, y);
  });

  // Read every pixel. The "alpha" value (0 to 1) says how much ink is there.
  const d = g.getImageData(0, 0, cols, rows).data;
  const out = [];
  for (let i = 0; i < cols * rows; i++) {
    const v = d[i * 4 + 3] / 255;
    // under 0.35 = basically empty, so leave blank. Otherwise pick a character
    // from RAMP: faint = light characters, solid = dense ones.
    out.push(v < 0.35 ? '' : RAMP[Math.min(RAMP.length - 1, Math.floor(((v - 0.35) / 0.65) * RAMP.length))]);
  }
  return out;
}

// Works out the grid size, then builds the starting characters.
// Runs at the start and whenever the screen width changes.
function layoutAscii() {
  dpr = window.devicePixelRatio || 1;

  // Decide if the longest word needs two lines: if it would have to shrink
  // a lot to fit on one line (this only happens on small phones), allow 2.
  asciiEl.style.height = '';
  W = asciiEl.getBoundingClientRect().width;
  const fs = parseFloat(getComputedStyle(asciiEl).fontSize);
  actx.font = 'bold ' + (fs * 1.3 * 0.85) + 'px Arial, Helvetica, sans-serif';
  const longest = Math.max(...WORDS.map(w => actx.measureText(w).width));
  lines = longest * 0.9 > W * 0.98 ? 2 : 1;
  asciiEl.style.height = (lines * 1.3) + 'em';

  // Make the canvas sharp on high-resolution screens
  const r = asciiEl.getBoundingClientRect();
  asciiEl.width = r.width * dpr;
  asciiEl.height = r.height * dpr;
  W = r.width; H = r.height;

  // Size of the character grid. Smaller cells = sharper word but tinier characters.
  chh = Math.max(6, Math.min(10, H / 20));   // cell height (between 6 and 10 pixels)
  cw = chh * 0.6;                            // cell width: characters are about 0.6x as wide as tall
  cols = Math.max(1, Math.floor(W / cw));
  rows = Math.max(1, Math.floor(H / chh));

  // Each cell remembers: its current character (ch), where it's heading (target),
  // when to start flickering (start), when to lock in (settle),
  // and its current flicker character (f) with the time to change it (fAt).
  cells = targetsFor(WORDS[wi]).map(ch => ({ ch, target: ch, start: 0, settle: 0, f: '', fAt: 0 }));
}

// Step d: switch to the next word
function nextWord() {
  wi = (wi + 1) % WORDS.length;                        // next word, looping back to the start
  asciiEl.setAttribute('aria-label', WORDS[wi]);       // update the screen-reader text
  const tg = targetsFor(WORDS[wi]);                    // the new word's characters
  const now = performance.now();
  cells.forEach((c, i) => {
    c.ch = c.target;                                   // what's showing now becomes the "old" character
    c.target = tg[i];                                  // new target
    // skip cells that are blank before and after (plus a few random ones that flicker for fun)
    const busy = c.ch !== '' || c.target !== '' || Math.random() < 0.04;
    if (reduceMotion || !busy) { c.start = c.settle = 0; return; }
    c.start = now + Math.random() * 500;                // each cell starts at a slightly different time
    c.settle = c.start + 500 + Math.random() * 700;     // then flickers for a bit before locking in
  });
}

// Step c: draw every character. Runs every frame.
function drawAscii() {
  const now = performance.now();
  actx.setTransform(dpr, 0, 0, dpr, 0, 0);
  actx.clearRect(0, 0, asciiEl.width, asciiEl.height);   // wipe the last frame
  actx.font = 'bold ' + (chh * 1.05) + 'px "Helvetica Neue", Helvetica, Arial, sans-serif';
  actx.textAlign = 'center';
  actx.textBaseline = 'middle';

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    let ch, scrambling = false;

    if (now < c.start) ch = c.ch;                        // waiting: still shows the old character
    else if (now < c.settle) {                           // flickering: random characters
      if (now > c.fAt) {
        c.f = SET[Math.floor(Math.random() * SET.length)];
        c.fAt = now + 50 + Math.random() * 70;           // change again in 50-120 ms
      }
      ch = c.f; scrambling = true;
    } else ch = c.target;                                // done: the final character

    if (!ch) continue;                                   // blank spot, draw nothing
    actx.fillStyle = scrambling ? '#F2A67B' : '#FFD38B'; // peach while flickering, yellow once settled
    // position = middle of this cell in the grid
    actx.fillText(ch, (i % cols + 0.5) * cw, (Math.floor(i / cols) + 0.5) * chh);
  }
  requestAnimationFrame(drawAscii);                      // ask the browser to call us again next frame
}

// Start everything
layoutAscii();
drawAscii();
setInterval(nextWord, 4200);   // change word every 4.2 seconds (4200 milliseconds)

// Re-layout if the screen WIDTH changes. We ignore height-only changes, because on
// phones the address bar hiding/showing while you scroll would trigger this constantly.
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; layoutAscii(); }
});


/* =====================================================================
   3. FILTER BAR AND CASE STUDY CARDS
   ===================================================================== */

const filterBtns = document.querySelectorAll('.filters button');   // the 4 words
const marker = document.querySelector('.filters .marker');         // the marker square
const caseEls = document.querySelectorAll('.case');                // all the cards
let current = document.querySelector('.filters [data-filter="all"]');   // the square starts on "all" (the top button)

// Show only the cards that match the chosen filter
function applyFilter(f) {
  // save the choice on the section, so other code (or CSS) can read it
  document.querySelector('.below').dataset.filter = f;
  caseEls.forEach(el => {
    // show it if the filter is "all" or the card's data-tags includes the filter
    const show = f === 'all' || el.dataset.tags.split(' ').includes(f);
    el.hidden = !show;
    if (show) {
      // remove and re-add the "in" class (with a forced reflow in between)
      // so the fade-up animation plays again
      el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    }
  });
}

// Slide the marker square next to the current word
function moveMarker() {
  const em = parseFloat(getComputedStyle(marker.parentElement).fontSize);   // 1em in pixels
  // x: always 1.3em to the left of the word (works for the column on desktop AND the row on phones)
  const x = current.offsetLeft - 1.3 * em;
  // y: vertically centered on the word
  const y = current.offsetTop + (current.offsetHeight - marker.offsetHeight) / 2;
  marker.style.transform = 'translate(' + x + 'px, ' + y + 'px)';   // CSS handles the sliding animation
}

// When a word is clicked: highlight it, un-highlight the others, move the square, filter the cards
filterBtns.forEach(btn => btn.addEventListener('click', () => {
  current = btn;
  filterBtns.forEach(b => {
    b.classList.toggle('is-active', b === btn);   // only the clicked one gets the highlight class
    b.setAttribute('aria-pressed', b === btn);    // tells screen readers which one is selected
  });
  moveMarker();
  applyFilter(btn.dataset.filter);
}));

// Starting state: filter set to "all" and the square placed next to "all"
document.querySelector('.below').dataset.filter = 'all';
moveMarker();
if (document.fonts) document.fonts.ready.then(moveMarker);   // re-place it once the font finishes loading
window.addEventListener('resize', moveMarker);               // and again whenever the screen resizes


/* =====================================================================
   4. CASE STUDY (FULL SCREEN) WITH THE DISSOLVE
   A card with data-open="case-bmw" opens the <dialog id="case-bmw">.
   Opening and closing both use the same dissolve as the opening animation:
     1. flickering characters cover the screen, appearing cell by cell
     2. while it's fully covered, we swap what's underneath (open or close the case study)
     3. the characters dissolve away to reveal it
   ===================================================================== */

const dissolveEl = document.getElementById('dissolve');   // the canvas the dissolve is drawn on
let transitioning = false;                                // true while a dissolve is playing, so clicks can't stack up

// Plays the dissolve and runs swap() while the screen is fully covered.
function dissolveSwap(swap) {
  if (transitioning) return;
  // No dissolve for people who want less motion (or very old browsers): just swap instantly
  if (reduceMotion || !dissolveEl || !dissolveEl.showPopover) { swap(); return; }
  transitioning = true;

  // ---- Settings you can change ----
  const COVER = 450;     // ms: how long the characters take to cover the screen
  const HOLD = 100;      // ms: the screen stays fully covered for a moment while we swap
  const REVEAL = 700;    // ms: how long the dissolve away takes
  const BG = '#0a0814';  // the cell background (same as the opening animation)
  const CHARS = ['.', '-', ':', '+', '=', '#', '#', '%', '/', '\\', '*', '<', '>', '0', '1', '?'];
  const COLS = ['#522D60', '#80426E', '#80426E', '#F2A67B', '#FFD38B'];

  // The grid of characters, sized like the opening animation
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth, H = window.innerHeight;
  dissolveEl.width = Math.round(W * dpr);
  dissolveEl.height = Math.round(H * dpr);
  const g = dissolveEl.getContext('2d');
  const cw = W < 700 ? 14 : 18, chh = cw * 1.5;
  const cols = Math.ceil(W / cw), rows = Math.ceil(H / chh), n = cols * rows;

  // Every cell gets its own moment to appear (on) and to disappear (off)
  const on = new Float32Array(n), off = new Float32Array(n);
  const ch = new Array(n), col = new Array(n);
  for (let i = 0; i < n; i++) {
    const dist = Math.hypot(((i % cols) + 0.5) / cols - 0.5, (Math.floor(i / cols) + 0.5) / rows - 0.5) / 0.71;   // 0 = center, 1 = corner
    on[i] = (0.75 * Math.random() + 0.25 * dist) * COVER;                 // mostly random, edges fill in a touch later
    off[i] = COVER + HOLD + (0.7 * Math.random() + 0.3 * dist) * REVEAL;  // mostly random, center clears a touch earlier
  }

  const SWAP_AT = COVER + HOLD, END = COVER + HOLD + REVEAL + 60;
  let t0 = null, swapped = false, lastFlicker = -999;

  const finish = () => {                       // always leave things clean, even if something went wrong
    g.clearRect(0, 0, dissolveEl.width, dissolveEl.height);
    try { dissolveEl.hidePopover(); } catch (e) {}
    transitioning = false;
  };

  function frame(now) {
    try {
      if (t0 === null) t0 = now;
      const t = now - t0;

      if (!swapped && t >= SWAP_AT) {
        swapped = true;
        swap();
        // Opening a dialog puts it in the "top layer", ABOVE this canvas. Hiding and re-showing the
        // canvas in the same moment puts it back on top (nobody sees a flash, the drawing is kept).
        dissolveEl.hidePopover();
        dissolveEl.showPopover();
        raiseCursor();                               // and again above the canvas and the new dialog
      }

      // pick new random characters about 12 times a second (the flicker)
      if (t - lastFlicker > 80) {
        for (let i = 0; i < n; i++) { ch[i] = CHARS[(Math.random() * CHARS.length) | 0]; col[i] = COLS[(Math.random() * COLS.length) | 0]; }
        lastFlicker = t;
      }

      // draw every cell that's "on" right now: a dark square with a character on it
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.font = 'bold ' + (chh * 0.9) + 'px "Helvetica Neue", Helvetica, Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < n; i++) {
        if (t < on[i] || t >= off[i]) continue;      // not on yet, or already dissolved
        const x = (i % cols) * cw, y = Math.floor(i / cols) * chh;
        g.fillStyle = BG;
        g.fillRect(x, y, cw + 1, chh + 1);           // +1 so there are no hairline gaps between cells
        g.fillStyle = col[i];
        g.fillText(ch[i], x + cw / 2, y + chh / 2);
      }

      if (t >= END) finish(); else requestAnimationFrame(frame);
    } catch (e) {                                    // safety net: never leave the page stuck under the canvas
      if (!swapped) { swapped = true; swap(); }
      finish();
    }
  }

  dissolveEl.showPopover();                          // show the canvas, then start drawing
  raiseCursor();                                     // keep the cursor above the dissolve
  requestAnimationFrame(frame);
}

// Open a case study: dissolve in, and while covered, show it full screen
function openStudy(dlg) {
  dissolveSwap(() => {
    dlg.scrollTop = 0;                               // always start at the top
    dlg.showModal();                                 // built-in: shows it on top and traps keyboard focus inside
    document.body.style.overflow = 'hidden';         // stop the page behind from scrolling
    raiseCursor();                                   // keep the cursor above the dialog
  });
}

// Close a case study: dissolve in over it, and while covered, close it
function closeStudy(dlg) {
  dissolveSwap(() => dlg.close());
}

document.querySelectorAll('[data-open]').forEach(card => {
  const dlg = document.getElementById(card.dataset.open);   // find the matching case study by its id
  const open = () => openStudy(dlg);
  card.addEventListener('click', e => { e.preventDefault(); open(); });   // preventDefault: the nav's About link shouldn't jump the page
  card.addEventListener('keydown', e => {            // Enter or Space opens it for keyboard users
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  });
});

// Cards with data-href aren't case studies: they just open a website in a new tab
document.querySelectorAll('.case[data-href]').forEach(card => {
  const go = () => window.open(card.dataset.href, '_blank', 'noopener');
  card.addEventListener('click', go);
  card.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
  });
});

document.querySelectorAll('dialog.study').forEach(dlg => {
  dlg.addEventListener('close', () => { document.body.style.overflow = ''; });   // page scrolls again
  dlg.addEventListener('cancel', e => { e.preventDefault(); closeStudy(dlg); }); // the Esc key: use the dissolve instead of closing instantly
  dlg.querySelector('.study-close').addEventListener('click', () => closeStudy(dlg));   // the X button
});


/* =====================================================================
   5. CURSOR
   On devices with a mouse, the normal arrow is hidden and replaced by a tiny purple square
   that follows the mouse. Over a case study card it turns into a "View case study" pill, and
   over links and buttons the square grows a little. Touch screens skip all of this.
   ===================================================================== */

const cursorEl = document.getElementById('cursor');
const hasMouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;   // a real mouse or trackpad?

// Things in the browser's "top layer" (the dialog, the dissolve) draw above everything else, and
// whichever was shown last is on top. Hiding and re-showing the cursor puts it back on top.
// Other code calls this after showing something new. (Function declarations can be called from
// code above them, which is why section 4 can use it.)
function raiseCursor() {
  if (!hasMouse || !cursorEl || !cursorEl.showPopover) return;
  try { cursorEl.hidePopover(); cursorEl.showPopover(); } catch (e) {}
}

(function () {
  if (!hasMouse || !cursorEl || !cursorEl.showPopover) return;
  cursorEl.showPopover();                // put the cursor in the top layer right away

  const pillEl = cursorEl.querySelector('.pill');
  let tx = -100, ty = -100;   // where the mouse is (the target)
  let x = -100, y = -100;     // where the cursor is right now (it eases toward the target)
  let running = false;        // is the follow loop going?
  let seen = false;           // has the mouse moved yet?

  // Each frame, move the cursor 30% of the way to the mouse: a soft, slightly trailing feel
  function loop() {
    x += (tx - x) * 0.3;
    y += (ty - y) * 0.3;
    cursorEl.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
    // stop looping once it has caught up, so it isn't running for nothing
    if (Math.abs(tx - x) > 0.1 || Math.abs(ty - y) > 0.1) requestAnimationFrame(loop);
    else running = false;
  }
  function follow() { if (!running) { running = true; requestAnimationFrame(loop); } }

  // Decide which look to use for whatever is under the mouse
  function updateLook(el) {
    const card = el && el.closest && el.closest('.case[data-open], .case[data-href]');   // a clickable card
    const link = el && el.closest && el.closest('a, button, [data-open], [data-href], [data-flip]');  // any link, button, or card
    if (card) pillEl.textContent = card.dataset.href ? 'Visit website ↗' : 'View case study';   // the pill's words depend on the card
    cursorEl.classList.toggle('card', !!card);                                   // pill
    cursorEl.classList.toggle('link', !!link && !card);                          // bigger square
  }

  const onMove = e => {
    tx = e.clientX; ty = e.clientY;
    if (!seen) { seen = true; x = tx; y = ty; cursorEl.classList.add('show'); }   // first move: appear right at the mouse
    updateLook(e.target);
    follow();
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('pointermove', onMove);   // also while a drawing stroke holds the pointer (the browser then sends only pointer events)
  document.addEventListener('mouseleave', () => cursorEl.classList.remove('show'));            // mouse left the window
  document.addEventListener('mouseenter', () => { if (seen) cursorEl.classList.add('show'); });
  // after a click, look again: a click on a card starts the dissolve (which covers the card, so the
  // pill gives way to the plain square), while a click on a filter button keeps the bigger square
  document.addEventListener('click', () => setTimeout(() => updateLook(document.elementFromPoint(tx, ty)), 50));
  // scrolling moves things under a still mouse, so look again after each scroll (capture = also catches scrolling inside the pop-up)
  let scrollQueued = false;
  window.addEventListener('scroll', () => {
    if (!seen || scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => { scrollQueued = false; updateLook(document.elementFromPoint(tx, ty)); });
  }, { passive: true, capture: true });
})();


/* =====================================================================
   6. KALEIDOSOUL THUMBNAIL
   A little WebGL shader inside the Kaleidosoul card. It takes your four
   mandala posters and warps them like flowing ink (a noise-driven
   "domain warp"), then dissolves from one poster to the next. The posters
   load only once the card scrolls into view, it pauses when off screen,
   and it shows a still poster if the visitor prefers reduced motion or
   WebGL isn't available.
   ===================================================================== */
(function () {
  const box = document.querySelector('.thumb.kaleido');
  if (!box) return;

  const POSTERS = ['images/kaleidosoul-automated-1.jpg', 'images/kaleidosoul-automated-2.jpg',
                   'images/kaleidosoul-people-1.jpg', 'images/kaleidosoul-people-2.jpg'];
  const IMG_ASPECT = 1036 / 1600;      // width / height of the poster images
  const HOLD = 7, FADE = 3.2;          // seconds each poster stays, and how long the dissolve takes
  const AMT = 0.45, SPEED = 0.4;       // how strongly it flows, and how fast
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function still() { box.style.background = '#fff url(' + POSTERS[0] + ') center / cover'; }

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false });
  if (reduce || !gl) { still(); return; }
  box.appendChild(canvas);

  const vert = 'attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }';
  const frag = `
  precision highp float;
  uniform sampler2D uA, uB;
  uniform vec2 uRes;
  uniform float uT, uMix, uAmt, uImgAsp;
  vec2 h2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return -1.0 + 2.0*fract(sin(p)*43758.5453123); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f);
    return mix(mix(dot(h2(i),f), dot(h2(i+vec2(1,0)),f-vec2(1,0)),u.x),
               mix(dot(h2(i+vec2(0,1)),f-vec2(0,1)), dot(h2(i+vec2(1,1)),f-vec2(1,1)),u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5; mat2 r = mat2(0.8,-0.6,0.6,0.8);
    for(int i=0;i<5;i++){ v += a*noise(p); p = r*p*2.02 + 3.1; a *= 0.5; }
    return v;
  }
  vec2 mirror(vec2 uv){ vec2 m = mod(uv, 2.0); return 1.0 - abs(m - 1.0); }
  vec2 toImg(vec2 p){
    float k = max(1.0, (uRes.x/uRes.y)/uImgAsp);        // fill the card like background-size: cover
    float zoom = 1.0 + 0.06*sin(uT*0.07);
    vec2 uv = vec2(p.x/uImgAsp, p.y)/(k*zoom) + 0.5;
    uv += vec2(sin(uT*0.031), cos(uT*0.023))*0.08;
    return mirror(uv);
  }
  void main(){
    vec2 p = (gl_FragCoord.xy - 0.5*uRes)/uRes.y;
    float t = uT, s = 1.35;
    vec2 q = vec2(fbm(p*s + vec2(0.0, t*0.06)), fbm(p*s + vec2(5.2, 1.3) - t*0.05));
    vec2 r = vec2(fbm(p*s + 3.2*q + vec2(1.7, 9.2) + t*0.09), fbm(p*s + 3.2*q + vec2(8.3, 2.8) - t*0.07));
    vec2 warp = r * uAmt * 0.55, wp = p + warp;
    vec2 ca = normalize(warp + 1e-4) * (0.0012 + 0.0035*uAmt);   // slight colour fringe, like wet ink
    vec3 colA = vec3(texture2D(uA, toImg(wp + ca)).r, texture2D(uA, toImg(wp)).g, texture2D(uA, toImg(wp - ca)).b);
    vec3 colB = vec3(texture2D(uB, toImg(wp + ca)).r, texture2D(uB, toImg(wp)).g, texture2D(uB, toImg(wp - ca)).b);
    float n = fbm(p*1.6 + q*1.5 + t*0.05)*0.9 + 0.5;               // liquid dissolve between posters
    float m = 1.0 - smoothstep(uMix*1.4 - 0.2, uMix*1.4 - 0.02, n);
    vec3 col = mix(colB, colA, m);
    float l = dot(col, vec3(0.299,0.587,0.114));
    gl_FragColor = vec4(clamp(mix(vec3(l), col, 1.18), 0.0, 1.0), 1.0);   // a little saturation so the pastels glow
  }`;

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  let prog, U = {}, tex = [], loaded = 0;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog); gl.useProgram(prog);
  } catch (e) { canvas.remove(); still(); return; }

  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const aLoc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
  ['uA','uB','uRes','uT','uMix','uAmt','uImgAsp'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
  gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1); gl.uniform1f(U.uImgAsp, IMG_ASPECT); gl.uniform1f(U.uAmt, AMT);

  // posters become textures (a white pixel stands in until each one loads)
  tex = POSTERS.map(() => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
     [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    return t;
  });
  function loadPosters() {
    POSTERS.forEach((src, i) => {
      const img = new Image();
      img.onload = () => {
        try {
          gl.bindTexture(gl.TEXTURE_2D, tex[i]);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          loaded++;
        } catch (e) {            // browsers block this when the page is opened straight from a folder (file://) -> show a still poster
          failed = true; canvas.remove(); still();
        }
      };
      img.src = (window.THUMB_IMAGES && THUMB_IMAGES.posters[i]) || src;   // embedded copy first (works from a folder), file as backup
    });
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(box.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(box.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  new ResizeObserver(resize).observe(box); resize();

  let failed = false, cur = 0, next = 0, mix = 1, fading = false, hold = 0, t = 0, last = 0, visible = false, started = false, raf = 0;
  function frame(now) {
    raf = 0;
    if (!visible || failed) return;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    t += dt * (0.25 + SPEED * 2.2);
    if (fading) { mix -= dt / FADE; if (mix <= 0) { mix = 1; cur = next; fading = false; hold = 0; } }
    else if (loaded === POSTERS.length && (hold += dt) > HOLD) { next = (cur + 1) % POSTERS.length; fading = true; mix = 1; }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[fading ? next : cur]);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uT, t);
    gl.uniform1f(U.uMix, fading ? mix : 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    raf = requestAnimationFrame(frame);
  }

  // Load on first sight, then run only while visible (or while a filter hides the card, it stops).
  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible && !started) { started = true; loadPosters(); }
    if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }).observe(box);
})();


/* =====================================================================
   7. BOOK GARDEN THUMBNAIL
   A white card where one tree grows branch by branch, holds for a moment,
   fades out, and then the next tree grows. Each tree is built with
   recursion (a branch that splits into smaller branches) and mirrors the
   book-garden rules: color = genre, number of branches = page count, and
   the shape on each branch tip = how it felt to finish the book. The
   colors and shapes below are stand-ins; edit the TREES list to match
   your real books. It pauses when off screen and shows one finished tree
   if the visitor prefers reduced motion.
   ===================================================================== */
(function () {
  const box = document.querySelector('.thumb.tree');
  if (!box) return;
  const ctx0 = document.createElement('canvas');
  const ctx = ctx0.getContext('2d');
  box.appendChild(ctx0);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // One entry per tree: seed (changes the shape), depth (more depth = more branches = more pages),
  // colors (trunk -> branch tips), and the tip shape (star, circle, triangle, square, x, half)
  const TREES = [
    { seed: 3,  depth: 7, from: '#522D60', to: '#B15CC8', shape: 'star' },
    { seed: 11, depth: 6, from: '#80426E', to: '#E0555F', shape: 'circle' },
    { seed: 21, depth: 7, from: '#1F4E5F', to: '#4FB3A9', shape: 'triangle' },
    { seed: 8,  depth: 5, from: '#7A4B1E', to: '#F2A67B', shape: 'half' },
    { seed: 34, depth: 7, from: '#2A3B8F', to: '#6FA8FF', shape: 'x' },
    { seed: 5,  depth: 6, from: '#2F5D3A', to: '#9ACD6B', shape: 'square' },
  ];
  const GROW = 4.2, HOLD = 2.0, FADE = 1.1;   // seconds: growing, standing still, fading out

  function rng(seed) { let s = seed * 9301 + 49297; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mixCol = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';

  // Build the tree once as a list of branches (this is the recursion)
  function build(tree, W, H) {
    const rand = rng(tree.seed), segs = [], tips = [];
    const unit = GROW / (tree.depth + 1);
    function branch(x, y, ang, len, depth, start) {
      const x2 = x + Math.sin(ang) * len, y2 = y - Math.cos(ang) * len;
      segs.push({ x, y, x2, y2, depth, start, dur: unit });
      if (depth >= tree.depth) { tips.push({ x: x2, y: y2, start: start + unit }); return; }
      const kids = rand() < 0.18 ? 3 : 2;                         // usually forks in two, sometimes three
      for (let i = 0; i < kids; i++) {
        const spread = (i - (kids - 1) / 2) * (0.5 + rand() * 0.35) + (rand() - 0.5) * 0.25;
        branch(x2, y2, ang + spread, len * (0.7 + rand() * 0.12), depth + 1, start + unit + rand() * unit * 0.25);
      }
    }
    branch(W / 2, H * 0.87, (rand() - 0.5) * 0.1, H * 0.185, 0, 0);
    return { segs, tips };
  }

  function tipShape(shape, x, y, r) {
    ctx.beginPath();
    if (shape === 'circle') ctx.arc(x, y, r, 0, 6.283);
    else if (shape === 'half') ctx.arc(x, y, r, Math.PI, 0);
    else if (shape === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
    else if (shape === 'triangle') { ctx.moveTo(x, y - r * 1.2); ctx.lineTo(x + r * 1.1, y + r * .8); ctx.lineTo(x - r * 1.1, y + r * .8); ctx.closePath(); }
    else if (shape === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .5 : r * 1.3; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); }
    else if (shape === 'x') { ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.lineWidth = r * .55; ctx.stroke(); return; }
    ctx.fill();
  }

  let W = 0, H = 0, scale = 1, cur = 0, built = null, t = 0, last = 0, visible = false, raf = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = box.clientWidth; H = box.clientHeight; scale = H / 225;
    ctx0.width = Math.round(W * dpr); ctx0.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    built = build(TREES[cur], W, H);
    if (reduce) { t = GROW + 1; draw(); }
  }
  new ResizeObserver(resize).observe(box);

  function draw() {
    const T = TREES[cur], A = hex(T.from), B = hex(T.to);
    ctx.clearRect(0, 0, W, H);
    const fadeT = t - GROW - HOLD;
    ctx.globalAlpha = fadeT > 0 ? Math.max(0, 1 - fadeT / FADE) : 1;
    ctx.lineCap = 'round';
    built.segs.forEach(s => {
      const p = Math.min(1, Math.max(0, (t - s.start) / s.dur));
      if (p <= 0) return;
      const e = 1 - Math.pow(1 - p, 2);                              // eases out, so each branch slows as it finishes
      ctx.strokeStyle = mixCol(A, B, s.depth / T.depth);
      ctx.lineWidth = Math.max(.9, (T.depth - s.depth + 1) * .8 * scale);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + (s.x2 - s.x) * e, s.y + (s.y2 - s.y) * e); ctx.stroke();
    });
    ctx.fillStyle = ctx.strokeStyle = mixCol(A, B, 1);
    built.tips.forEach(p => {
      const k = Math.min(1, Math.max(0, (t - p.start) / .5));
      if (k > 0) tipShape(T.shape, p.x, p.y, 2.8 * scale * (1 - Math.pow(1 - k, 3)));   // each shape pops in when its branch ends
    });
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    raf = 0;
    if (!visible) return;
    t += Math.min((now - last) / 1000, 0.05); last = now;
    if (t > GROW + HOLD + FADE) { cur = (cur + 1) % TREES.length; built = build(TREES[cur], W, H); t = 0; }   // next tree
    draw();
    raf = requestAnimationFrame(frame);
  }

  resize();
  if (!reduce) new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }).observe(box);
})();


/* =====================================================================
   8. UGA MOTORSPORTS THUMBNAIL
   A soft, grainy red-and-black fluid that drifts and swirls, with the white
   UGA Motorsports logo sitting on top, perfectly still. The fluid is drawn
   by a small WebGL shader (layers of noise that bend each other, then get
   colored from black through deep red to a hot red glow, plus a little film
   grain). The logo comes from a mask picture (white where the logo is).
   Falls back to the original still image if WebGL is missing, the visitor
   prefers reduced motion, or the browser blocks the picture (opening the
   page straight from a folder).
   ===================================================================== */
(function () {
  const box = document.querySelector('.thumb.motor');
  if (!box) return;
  const MASK = 'images/motorsports-logo-mask.png';
  const IMG_ASPECT = 1200 / 635;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function still() { box.style.background = '#8b1c1c url(images/motorsports-logo-red.jpg) center / cover'; }

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false });
  if (reduce || !gl) { still(); return; }
  box.appendChild(canvas);

  const vert = 'attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }';
  const frag = `
  precision highp float;
  uniform sampler2D uMask;
  uniform vec2 uRes;
  uniform float uT, uImgAsp;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec2 h2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return -1.0 + 2.0*fract(sin(p)*43758.5453123); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f);
    return mix(mix(dot(h2(i),f), dot(h2(i+vec2(1,0)),f-vec2(1,0)),u.x),
               mix(dot(h2(i+vec2(0,1)),f-vec2(0,1)), dot(h2(i+vec2(1,1)),f-vec2(1,1)),u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5; mat2 r = mat2(0.8,-0.6,0.6,0.8);
    for(int i=0;i<2;i++){ v += a*noise(p); p = r*p*2.0 + 3.1; a *= 0.45; }
    return v;
  }
  void main(){
    vec2 uv = gl_FragCoord.xy / uRes;
    float ca = uRes.x / uRes.y;
    vec2 p = (gl_FragCoord.xy - 0.5*uRes) / uRes.y;
    float t = uT * 0.35;

    // the fluid: noise that is bent by more noise, so it swirls instead of just sliding
    vec2 q = vec2(fbm(p*0.7 + vec2(0.0, t*0.6)), fbm(p*0.7 + vec2(5.2, 1.3) - t*0.5));
    vec2 r = vec2(fbm(p*0.6 + 1.6*q + vec2(1.7, 9.2) + t*0.45), fbm(p*0.6 + 1.6*q + vec2(8.3, 2.8) - t*0.4));
    float s = clamp(fbm(p*0.55 + 1.5*r) * 2.3 + 0.4, 0.0, 1.0);

    // colors: black -> deep red -> bright red -> a hot glow at the brightest spots
    vec3 col = mix(vec3(0.02, 0.0, 0.01), vec3(0.5, 0.02, 0.06), smoothstep(0.25, 0.55, s));
    col = mix(col, vec3(0.95, 0.1, 0.13), smoothstep(0.5, 0.85, s));
    col = mix(col, vec3(1.0, 0.4, 0.32), smoothstep(0.85, 1.0, s) * 0.5);

    // fine film grain, refreshed a few times a second
    col += (hash(gl_FragCoord.xy + floor(uT * 10.0)) - 0.5) * 0.14;

    // the white logo goes on top (the mask is cropped the same way as background-size: cover)
    vec2 iuv = vec2((uv.x - 0.5) * min(1.0, ca / uImgAsp) + 0.5, (uv.y - 0.5) * min(1.0, uImgAsp / ca) + 0.5);
    float m = texture2D(uMask, iuv).r;
    gl_FragColor = vec4(clamp(mix(col, vec3(1.0), m), 0.0, 1.0), 1.0);
  }`;
  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog); gl.useProgram(prog);
  } catch (e) { canvas.remove(); still(); return; }

  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const aLoc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['uMask','uRes','uT','uImgAsp'].forEach(n => U[n] = gl.getUniformLocation(prog, n));
  gl.uniform1i(U.uMask, 0); gl.uniform1f(U.uImgAsp, IMG_ASPECT);

  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]));   // empty (no logo) until the mask loads
  [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
   [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
  let failed = false;
  function loadMask() {
    const img = new Image();
    img.onload = () => {
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      } catch (e) { failed = true; canvas.remove(); still(); }
    };
    img.src = (window.THUMB_IMAGES && THUMB_IMAGES.mask) || MASK;   // embedded copy first (works from a folder), file as backup
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(box.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(box.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  new ResizeObserver(resize).observe(box); resize();

  let t = 0, last = 0, visible = false, started = false, raf = 0;
  function frame(now) {
    raf = 0;
    if (!visible || failed) return;
    t += Math.min((now - last) / 1000, 0.05); last = now;
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uT, t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    raf = requestAnimationFrame(frame);
  }
  // load the logo mask when the card first scrolls into view; animate only while visible
  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible && !started) { started = true; loadMask(); }
    if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }).observe(box);
})();


/* =====================================================================
   9. POLAROID STACK (About page)
   The polaroids sit in a pile. Clicking the pile (or pressing Enter or
   Space when it's focused) slides the top photo off to the side and
   tucks it under the others, so you can keep flipping through them.
   Each card's place in the pile is a number (--k: 0 = top) that the CSS
   turns into an offset and a tilt.
   ===================================================================== */
(function () {
  const stack = document.querySelector('[data-flip]');
  if (!stack) return;
  const cards = Array.from(stack.querySelectorAll('.polaroid'));
  const count = document.querySelector('[data-flip-count]');
  let order = cards.slice();       // order[0] is the card on top
  let busy = false;

  function layout() {
    order.forEach((c, k) => {
      c.style.setProperty('--k', k);                 // its place in the pile (0 = top)
      c.classList.toggle('top', k === 0);
      c.classList.toggle('deep', k >= 5);            // hide cards buried too deep
    });
    if (count) count.textContent = (cards.indexOf(order[0]) + 1) + ' / ' + cards.length;
  }
  function flip() {
    if (busy || cards.length < 2) return;
    busy = true;
    const top = order[0];
    top.classList.add('leaving');                    // 1. slide out to the side, still on top of the pile
    const done = () => {
      order.push(order.shift());                     // 2. it becomes the last card, so it now sits BEHIND all the others...
      top.classList.remove('leaving');
      layout();                                      //    ...and slides back in underneath while the rest move forward
      setTimeout(() => { busy = false; }, 420);
    };
    setTimeout(done, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 340);
  }
  stack.addEventListener('click', flip);
  stack.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  layout();
})();


/* ---------------------------------------------------------------------------------------------
   10. DOODLE MODE (About page)
   "Doodle on this page" turns on a transparent drawing layer over the page. Visitors can draw with
   a pen, stamp stickers, erase, undo, clear, and save a picture. It is private: nothing is stored
   anywhere, and it all clears when the About page closes.
   Every stroke and sticker is kept in the `ops` list, so undo and resizing just redraw the list.
   --------------------------------------------------------------------------------------------- */
(function () {
  const dlg = document.getElementById('case-about');
  const cv = document.getElementById('doodle-canvas');
  const bar = document.getElementById('doodle-bar');
  const openBtn = dlg && dlg.querySelector('.doodle-open');
  if (!dlg || !cv || !bar || !openBtn) return;
  const ctx = cv.getContext('2d');
  const stickerRow = document.getElementById('db-stickers');

  const PEN = [4, 9, 18], ERASER = [16, 30, 56], STICKER = [34, 54, 84];   // the S / M / L sizes, in pixels
  let tool = 'pen', size = 0, sticker = 'heart';   // size 0 = the small size, always
  const color = '#FFF6EA';   // everything is cream
  let ops = [], live = null, liveFrom = null, on = false, cssW = 0, cssH = 0, dpr = 1;

  // ---- drawing helpers (all coordinates are in CSS pixels, relative to the page content) ----
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  function styleFor(op) {
    ctx.globalCompositeOperation = op.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = op.color; ctx.fillStyle = op.color; ctx.lineWidth = op.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  }
  function dot(op, p) { styleFor(op); ctx.beginPath(); ctx.arc(p.x, p.y, op.w / 2, 0, Math.PI * 2); ctx.fill(); }
  function seg(op, from, ctrl, to) { styleFor(op); ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.quadraticCurveTo(ctrl.x, ctrl.y, to.x, to.y); ctx.stroke(); }
  function line(op, from, to) { styleFor(op); ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke(); }
  function drawStroke(op) {
    const p = op.pts;
    if (p.length === 1) { dot(op, p[0]); return; }
    let from = p[0];
    for (let i = 1; i < p.length - 1; i++) { const to = mid(p[i], p[i + 1]); seg(op, from, p[i], to); from = to; }
    line(op, from, p[p.length - 1]);
  }

  // The stickers, drawn from shapes (so they take whatever color is picked)
  function drawSticker(op) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.translate(op.x, op.y); ctx.rotate(op.rot); const r = op.s / 2; ctx.fillStyle = op.color; ctx.strokeStyle = '#3A2046'; ctx.lineWidth = Math.max(1.5, op.s / 22); ctx.lineJoin = 'round';
    ctx.beginPath();
    if (op.kind === 'heart') {
      ctx.moveTo(0, r * 0.9); ctx.bezierCurveTo(-r * 1.3, r * 0.1, -r * 0.9, -r * 0.95, 0, -r * 0.35); ctx.bezierCurveTo(r * 0.9, -r * 0.95, r * 1.3, r * 0.1, 0, r * 0.9); ctx.closePath();
    } else if (op.kind === 'star') {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath();
    } else if (op.kind === 'sparkle') {
      ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0); ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r); ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0); ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r); ctx.closePath();
    } else if (op.kind === 'flower') {
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; ctx.moveTo(Math.cos(a) * r * 0.55 + r * 0.42, Math.sin(a) * r * 0.55); ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.42, 0, Math.PI * 2); }
    } else {   // smile
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.stroke();
    if (op.kind === 'flower') { ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2); ctx.fillStyle = '#3A2046'; ctx.fill(); }
    if (op.kind === 'smile') {
      ctx.fillStyle = '#3A2046'; ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.2, r * 0.1, 0, Math.PI * 2); ctx.arc(r * 0.35, -r * 0.2, r * 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.5, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    }
    ctx.restore();
  }

  function redraw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cssW, cssH);
    ops.forEach(op => op.type === 'sticker' ? drawSticker(op) : drawStroke(op));
    ctx.globalCompositeOperation = 'source-over';
  }

  // Keep the canvas as big as the page content, so doodles scroll along with the page
  function fit() {
    const body = dlg.querySelector('.study-body');
    const w = dlg.clientWidth, h = Math.max(dlg.clientHeight, body ? body.offsetHeight : 0);
    if (!w || !h) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === cssW && h === cssH && cv.width === Math.round(w * dpr)) return;
    cssW = w; cssH = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    redraw();
  }
  window.addEventListener('resize', () => { if (dlg.open) fit(); });

  // ---- pointer input ----
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', e => {
    if (!on || e.button > 0) return;
    e.preventDefault();
    const p = pos(e);
    if (tool === 'sticker') {
      const op = { type: 'sticker', kind: sticker, x: p.x, y: p.y, s: STICKER[size], rot: (Math.random() - 0.5) * 0.7, color };
      ops.push(op); drawSticker(op); return;
    }
    cv.setPointerCapture(e.pointerId);
    live = { type: 'stroke', tool, color, w: (tool === 'eraser' ? ERASER : PEN)[size], pts: [p] };
    ops.push(live); liveFrom = p; dot(live, p);
  });
  cv.addEventListener('pointermove', e => {
    if (!live) return;
    const p = pos(e); live.pts.push(p); const n = live.pts.length - 1;
    if (n >= 2) { const to = mid(live.pts[n - 1], p); seg(live, liveFrom, live.pts[n - 1], to); liveFrom = to; }
    else line(live, liveFrom, p);
  });
  const endStroke = () => { if (!live) return; if (live.pts.length > 1) line(live, liveFrom, live.pts[live.pts.length - 1]); live = null; ctx.globalCompositeOperation = 'source-over'; };
  cv.addEventListener('pointerup', endStroke); cv.addEventListener('pointercancel', endStroke);

  // ---- the cursor turns into a pencil / eraser / sticker while drawing ----
  const PENCIL = '<svg viewBox="0 0 32 32" stroke="#3A2046" stroke-width="1.2" stroke-linejoin="round"><polygon points="3,29 10.45,26.55 5.45,21.55" fill="#F2C894"/><polygon points="3,29 5.5,27.9 4.1,26.5" fill="#3A2046"/><polygon points="10.45,26.55 5.45,21.55 18.9,8.1 23.9,13.1" fill="var(--tool-color,#FF9EC4)"/><polygon points="18.9,8.1 23.9,13.1 26.7,10.3 21.7,5.3" fill="#E9C9B8"/></svg>';
  const ERASER_ICON = '<svg viewBox="0 0 32 32" stroke="#3A2046" stroke-width="1.2" stroke-linejoin="round"><polygon points="8.9,30.9 1.1,23.1 6.19,18.01 13.99,25.81" fill="#FFF6EA"/><polygon points="6.19,18.01 13.99,25.81 20.2,19.6 12.4,11.8" fill="#F4A6B7"/></svg>';
  const GLYPH = { heart: '♥', star: '★', sparkle: '✦', flower: '✿', smile: '☺' };
  const toolIcon = cursorEl && cursorEl.querySelector('.tool-icon');
  function updateCursor() {
    if (!toolIcon) return;
    cursorEl.style.setProperty('--tool-color', color);
    toolIcon.className = 'tool-icon ' + tool;
    toolIcon.innerHTML = tool === 'pen' ? PENCIL : tool === 'eraser' ? ERASER_ICON : GLYPH[sticker];
  }
  const showTool = v => { if (cursorEl) cursorEl.classList.toggle('drawing', v && on); };
  cv.addEventListener('pointerenter', () => showTool(true));
  cv.addEventListener('pointerleave', () => showTool(false));

  // ---- toolbar ----
  function press(group, btn) { group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === btn))); }
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const grp = b.parentElement;
    if (b.dataset.tool) { tool = b.dataset.tool; press(grp, b); stickerRow.hidden = tool !== 'sticker'; }
    else if (b.dataset.size) { size = +b.dataset.size; press(grp, b); }
    else if (b.dataset.sticker) { sticker = b.dataset.sticker; press(grp, b); }
    else if (b.dataset.act === 'undo') { ops.pop(); redraw(); }
    else if (b.dataset.act === 'exit') setOn(false);
    updateCursor();
  });

  // Save: the doodles on the plum page color, as a PNG
  function save() {
    const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height;
    const g = out.getContext('2d'); g.fillStyle = '#3A2046'; g.fillRect(0, 0, out.width, out.height); g.drawImage(cv, 0, 0);
    out.toBlob(blob => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'nia-doodle.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
  }

  function setOn(v) {
    on = v; dlg.classList.toggle('doodling', v); bar.hidden = !v; showTool(false); if (v) updateCursor();
    if (v) { fit(); const first = bar.querySelector('[data-tool="pen"]'); if (first) first.focus({ preventScroll: true }); }
    else openBtn.focus({ preventScroll: true });
  }
  openBtn.addEventListener('click', () => setOn(true));

  // Closing the About page wipes the doodle, so every visit starts fresh
  dlg.addEventListener('close', () => { on = false; showTool(false); dlg.classList.remove('doodling'); bar.hidden = true; ops = []; live = null; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); });
  dlg.addEventListener('keydown', e => { if (e.key === 'Escape' && on) { e.preventDefault(); setOn(false); } });   // Esc leaves doodle mode first, then closes the page
})();

/* =====================================================================
   11. CASE STUDY LAYOUT: sticky section menu, before/after sliders,
   carousels and the back button. Works for every <dialog class="study cs">.
   ===================================================================== */
(function () {
  document.querySelectorAll('dialog.cs').forEach(function (dlg) {
    var btns = dlg.querySelectorAll('.cs-nav button');
    var sec = function (b) { return dlg.querySelector('#' + b.dataset.target); };
    btns.forEach(function (b) { b.addEventListener('click', function () { var t = sec(b); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
    function mark() {
      var cur = btns[0], top = dlg.getBoundingClientRect().top + 140;
      btns.forEach(function (b) { var t = sec(b); if (t && t.getBoundingClientRect().top <= top) cur = b; });
      if (dlg.scrollTop + dlg.clientHeight >= dlg.scrollHeight - 6) cur = btns[btns.length - 1];   // at the very bottom, highlight the last section
      btns.forEach(function (b) { b.classList.toggle('is-on', b === cur); });
    }
    dlg.addEventListener('scroll', mark, { passive: true });

    // before/after sliders
    dlg.querySelectorAll('.ba').forEach(function (ba) {
      var rg = ba.querySelector('input');
      if (rg) rg.addEventListener('input', function () { ba.style.setProperty('--pos', rg.value + '%'); });
    });

    // carousels (one or two pages in view)
    dlg.querySelectorAll('.car').forEach(function (car) {
      var tr = car.querySelector('.car-track'), sl = car.querySelectorAll('.car-slide'), dots = car.querySelector('.car-dots'),
          pv = car.querySelector('.prev'), nx = car.querySelector('.next');
      var step = function () { return sl[0].offsetWidth + 14; };
      var view = function () { return Math.max(1, Math.round(tr.clientWidth / step())); };
      var built = 0;
      var upd = function () {
        if (!sl[0].offsetWidth) return;   // dialog is closed
        var n = Math.max(1, sl.length - view() + 1);
        while (built < n) { dots.appendChild(document.createElement('i')); built++; }
        while (built > n) { dots.removeChild(dots.lastChild); built--; }
        var i = Math.max(0, Math.min(n - 1, Math.round(tr.scrollLeft / step())));
        Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('on', k === i); });
        pv.disabled = tr.scrollLeft < 4;
        nx.disabled = tr.scrollLeft + tr.clientWidth >= tr.scrollWidth - 4;
      };
      var go = function (d) { tr.scrollBy({ left: d * step(), behavior: 'smooth' }); };
      pv.addEventListener('click', function () { go(-1); });
      nx.addEventListener('click', function () { go(1); });
      tr.addEventListener('scroll', upd, { passive: true });
      tr.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') { go(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { go(-1); e.preventDefault(); } });
      window.addEventListener('resize', upd);
      dlg.addEventListener('transitionend', upd);
      new MutationObserver(function () { requestAnimationFrame(upd); }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
      upd();
    });

    var back = dlg.querySelector('.cs-back'), x = dlg.querySelector('.study-close');
    if (back && x) back.addEventListener('click', function () { x.click(); });
  });
})();

/* =====================================================================
   12. SUBURB TALKS THUMBNAIL: the show cover gets "spray painted" onto a bare
   brick wall. A spray nozzle sweeps across, and wherever it passes (tiny
   speckles that build up, like real spray paint) the finished cover shows
   through. It loops: bare wall -> spray -> hold -> fade -> again.
   Falls back to the plain picture if the visitor prefers reduced motion.
   (Uses a normal 2D canvas, so it also works when opened from a folder.)
   ===================================================================== */
(function () {
  const box = document.querySelector('.thumb.spray');
  if (!box) return;
  const SRC = box.dataset.src;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const still = () => { box.style.background = '#3a2f2a url(' + SRC + ') center / cover'; };
  box.style.background = '#3a2f2a url(' + SRC + ') center / cover';   // shown until the animation is ready
  if (reduce) return;

  const cover = new Image();
  cover.onerror = still;
  cover.onload = start;
  cover.src = SRC;

  function start() {
    const view = document.createElement('canvas'), vx = view.getContext('2d');
    const wall = document.createElement('canvas'), wx = wall.getContext('2d');
    const mask = document.createElement('canvas'), mx = mask.getContext('2d');
    const tmp  = document.createElement('canvas'), tx = tmp.getContext('2d');
    if (!vx) { still(); return; }
    box.appendChild(view);
    box.style.background = '#3a2f2a';

    let W = 0, H = 0, R = 0, alive = false, raf = 0, t0 = 0, last = null;

    // ---- timings (seconds) ----
    const PASS1 = 3.0, PASS2 = 1.8, FILL = 0.7, HOLD = 2.6, FADE = 0.7, PAUSE = 0.5;
    const TOTAL = PASS1 + PASS2 + FILL + HOLD + FADE + PAUSE;

    function rnd(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
    function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; }

    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = box.getBoundingClientRect();
      W = Math.max(2, Math.round(r.width * dpr)); H = Math.max(2, Math.round(r.height * dpr));
      [view, wall, mask, tmp].forEach(c => { c.width = W; c.height = H; });
      R = H * 0.17;
      drawWall();
      restart();
    }

    // bare, unpainted brick wall
    function drawWall() {
      const rows = 9, bh = H / rows, bw = bh * 2.3, rand = rnd(7);
      wx.fillStyle = '#6a5e56'; wx.fillRect(0, 0, W, H);                      // mortar
      for (let r = 0; r < rows + 1; r++) {
        const off = (r % 2) * bw / 2;
        for (let x = -bw; x < W + bw; x += bw) {
          const v = rand();
          wx.fillStyle = 'rgb(' + Math.round(88 + v * 26) + ',' + Math.round(70 + v * 16) + ',' + Math.round(62 + v * 14) + ')';
          wx.fillRect(x + off + 2, r * bh + 2, bw - 4, bh - 4);
        }
      }
      for (let i = 0; i < W * H / 120; i++) {                                 // grit
        wx.fillStyle = 'rgba(' + (rand() < .5 ? '255,255,255' : '0,0,0') + ',' + (rand() * .08).toFixed(3) + ')';
        wx.fillRect(rand() * W, rand() * H, 1.5, 1.5);
      }
      const g = wx.createRadialGradient(W / 2, H / 2, H * .2, W / 2, H / 2, H * .85);   // soft vignette
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)');
      wx.fillStyle = g; wx.fillRect(0, 0, W, H);
    }

    // where the nozzle is at time t (null when not spraying)
    function nozzle(t) {
      if (t < PASS1) {                      // pass 1: broad zig-zag rows over the whole wall
        const rows = 6, u = t / PASS1 * rows, row = Math.min(rows - 1, Math.floor(u)), f = u - row;
        const x = (row % 2 ? 1 - f : f) * (W + R) - R / 2;
        const y = (row + .5) / rows * H + Math.sin(f * Math.PI * 3 + row) * R * .35;
        return [x, y];
      }
      if (t < PASS1 + PASS2) {              // pass 2: slower up/down strokes through the middle, where the logo is
        const cols = 5, u = (t - PASS1) / PASS2 * cols, c = Math.min(cols - 1, Math.floor(u)), f = u - c;
        const x = W * (.12 + .76 * (c + .5) / cols) + Math.sin(f * Math.PI * 2 + c) * R * .3;
        const y = (c % 2 ? 1 - f : f) * H * .7 + H * .15;
        return [x, y];
      }
      return null;
    }

    function spray(x, y) {
      for (let i = 0; i < 70; i++) {                                           // fine speckle
        const a = Math.random() * 6.283, d = Math.abs(gauss()) * R * .95;
        mx.fillStyle = 'rgba(255,255,255,' + (0.45 + Math.random() * .55).toFixed(2) + ')';
        const s = (0.6 + Math.random() * 1.7) * (H / 260);
        mx.beginPath(); mx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, s, 0, 6.283); mx.fill();
      }
      const g = mx.createRadialGradient(x, y, 0, x, y, R * .8);               // soft body of the spray
      g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      mx.fillStyle = g; mx.beginPath(); mx.arc(x, y, R * .8, 0, 6.283); mx.fill();
    }

    function drawCover() {
      const s = Math.max(W / cover.width, H / cover.height), w = cover.width * s, h = cover.height * s;
      tx.globalCompositeOperation = 'source-over';
      tx.clearRect(0, 0, W, H);
      tx.drawImage(cover, (W - w) / 2, (H - h) / 2, w, h);
      tx.globalCompositeOperation = 'destination-in';
      tx.drawImage(mask, 0, 0);
    }

    function restart() { mx.clearRect(0, 0, W, H); last = null; t0 = performance.now(); }

    function frame(now) {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      let t = (now - t0) / 1000;
      if (t > TOTAL) { restart(); t = 0; }
      const p = nozzle(t);
      if (p) {
        if (last) { const n = 3; for (let i = 1; i <= n; i++) spray(last[0] + (p[0] - last[0]) * i / n, last[1] + (p[1] - last[1]) * i / n); }
        else spray(p[0], p[1]);
        last = p;
      } else last = null;
      if (t >= PASS1 + PASS2 && t < PASS1 + PASS2 + FILL) {                   // top up any thin spots
        mx.fillStyle = 'rgba(255,255,255,.13)'; mx.fillRect(0, 0, W, H);
      }
      const fadeStart = PASS1 + PASS2 + FILL + HOLD;
      vx.globalAlpha = 1; vx.drawImage(wall, 0, 0);
      drawCover();
      const fade = t > fadeStart ? Math.max(0, 1 - (t - fadeStart) / FADE) : 1;
      vx.globalAlpha = fade; vx.drawImage(tmp, 0, 0); vx.globalAlpha = 1;
      if (p) {                                                                // the cloud of mist at the nozzle
        const g = vx.createRadialGradient(p[0], p[1], 0, p[0], p[1], R);
        g.addColorStop(0, 'rgba(255,140,190,.28)'); g.addColorStop(1, 'rgba(255,140,190,0)');
        vx.fillStyle = g; vx.beginPath(); vx.arc(p[0], p[1], R, 0, 6.283); vx.fill();
      }
    }

    new ResizeObserver(size).observe(box);
    new IntersectionObserver(entries => {                                      // only animate while it's on screen
      const on = entries[0].isIntersecting;
      if (on && !alive) { alive = true; restart(); raf = requestAnimationFrame(frame); }
      if (!on) { alive = false; cancelAnimationFrame(raf); }
    }, { threshold: 0.1 }).observe(box);
    size();
  }
})();

/* =====================================================================
   13. BMW CARD THUMBNAIL: the Mean Machine "turns" so you see every angle
   (side, back, other side, roof) in front of the stadium. Each angle is one of
   your flat renders, crossfading into the next.
   Pauses when the card is off screen. With reduced motion it just shows
   the first side view.
   ===================================================================== */
(function () {
  const box = document.querySelector('.thumb.spin');
  if (!box) return;
  const views = Array.from(box.querySelectorAll('.spin-view'));
  const shadow = box.querySelector('.spin-shadow');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  views.forEach(v => { v.style.width = v.dataset.w + '%'; v.style.bottom = v.dataset.b + '%'; });
  const ORDER = ['left', 'rear', 'right', 'top'];
  const byName = n => views.find(v => v.dataset.view === n);
  const HOLD = 1700, TURN = 650;
  const rest = 'translateX(-50%) rotateY(0deg) rotateX(0deg) scale(1)';
  const T = (ry, rx, sc) => 'translateX(-50%) rotateY(' + ry + 'deg) rotateX(' + rx + 'deg) scale(' + (sc || 1) + ')';

  function show(v) { v.style.opacity = 1; v.style.transform = rest; }
  function hide(v) { v.style.opacity = 0; }
  show(byName('left'));
  if (reduce) return;

  let i = 0, timer = 0, running = false;
  function turn() {
    const out = byName(ORDER[i]), inn = byName(ORDER[(i + 1) % ORDER.length]);
    const toTop = inn.dataset.view === 'top';
    const opt = { duration: 600, easing: 'ease-in-out', fill: 'forwards' };       // plain crossfade, no flip
    out.animate([{ opacity: 1, transform: rest }, { opacity: 0, transform: rest }], opt);
    inn.animate([{ opacity: 0, transform: rest }, { opacity: 1, transform: rest }], opt);
    shadow.style.opacity = toTop ? 0 : 1;
    setTimeout(() => { hide(out); show(inn); out.getAnimations().concat(inn.getAnimations()).forEach(a => a.cancel()); }, TURN + 20);
    i = (i + 1) % ORDER.length;
  }
  function loop() { turn(); timer = setTimeout(loop, HOLD + TURN); }

  new IntersectionObserver(entries => {
    const on = entries[0].isIntersecting;
    if (on && !running) { running = true; timer = setTimeout(loop, HOLD); }
    if (!on && running) { running = false; clearTimeout(timer); }
  }, { threshold: 0.2 }).observe(box);
})();
