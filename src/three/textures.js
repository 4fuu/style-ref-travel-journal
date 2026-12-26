import * as THREE from 'three';

const CJK = '"LXGW WenKai", "Noto Serif CJK SC", "Songti SC", serif';
const HAND = '"Caveat", "LXGW WenKai", cursive';
const COND = '"Bebas Neue", sans-serif';
const TYPE = '"Courier Prime", "Noto Sans CJK SC", monospace';
const SANS = '"Noto Sans CJK SC", "PingFang SC", sans-serif';

const TAPE_COLORS = {
  yellow: '#f8e194',
  blue: '#a7cfe4',
  coral: '#f0ad92',
  green: '#b9d49f',
};

let maxAnisotropy = 8;
export function setMaxAnisotropy(n) {
  maxAnisotropy = n;
}

const imageCache = new Map();
export function loadImage(src) {
  if (!src) return Promise.reject(new Error('missing image'));
  if (!imageCache.has(src)) {
    imageCache.set(
      src,
      new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`image failed: ${src}`));
        img.src = src;
      })
    );
  }
  return imageCache.get(src);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

function toTexture(c, { srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function grain(ctx, w, h, count, alpha, seed = 7) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 0.4 + rnd() * 1.5;
    ctx.fillStyle = `rgba(70,52,30,${alpha * rnd()})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function fibers(ctx, w, h, count, alpha, seed = 9) {
  const rnd = mulberry32(seed);
  ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const len = 6 + rnd() * 26;
    const ang = rnd() * Math.PI;
    ctx.strokeStyle = `rgba(80,60,35,${alpha * rnd()})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fitFont(ctx, text, maxWidth, startSize, weight, family, min = 12) {
  let size = startSize;
  while (size > min) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function drawCover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const srcAspect = iw / ih;
  const dstAspect = w / h;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;
  if (srcAspect > dstAspect) {
    sw = ih * dstAspect;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / dstAspect;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function cameraGlyph(ctx, cx, cy, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.085);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const w = size;
  const h = size * 0.72;
  roundRect(ctx, cx - w / 2, cy - h / 2 + size * 0.08, w, h, size * 0.12);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.2, cy - h / 2 + size * 0.08);
  ctx.lineTo(cx - w * 0.12, cy - h / 2 - size * 0.08);
  ctx.lineTo(cx + w * 0.12, cy - h / 2 - size * 0.08);
  ctx.lineTo(cx + w * 0.2, cy - h / 2 + size * 0.08);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.08, size * 0.16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/* ---------- shared paper textures ---------- */

let deskTexture;
export function makeDeskTexture() {
  if (deskTexture) return deskTexture;
  const c = canvas(1024, 1024);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(512, 470, 60, 512, 512, 760);
  grad.addColorStop(0, '#fdfdff');
  grad.addColorStop(0.5, '#f7f7fa');
  grad.addColorStop(1, '#e5e5e8');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 1024);
  grain(g, 1024, 1024, 7000, 0.055, 11);
  fibers(g, 1024, 1024, 900, 0.04, 21);
  deskTexture = toTexture(c);
  return deskTexture;
}

let kraftTexture;
export function makeKraftTexture() {
  if (kraftTexture) return kraftTexture;
  const c = canvas(512, 680);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 512, 680);
  grad.addColorStop(0, '#928781');
  grad.addColorStop(0.5, '#766963');
  grad.addColorStop(1, '#966f52');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 680);
  grain(g, 512, 680, 5200, 0.09, 5);
  fibers(g, 512, 680, 260, 0.06, 15);
  kraftTexture = toTexture(c);
  return kraftTexture;
}

let whitePaperTexture;
export function makeWhitePaperTexture() {
  if (whitePaperTexture) return whitePaperTexture;
  const c = canvas(512, 512);
  const g = c.getContext('2d');
  g.fillStyle = '#fbf8f1';
  g.fillRect(0, 0, 512, 512);
  grain(g, 512, 512, 2400, 0.045, 3);
  whitePaperTexture = toTexture(c);
  return whitePaperTexture;
}

/* ---------- binder decorations ---------- */

export async function makeInsertTexture(collection) {
  const c = canvas(900, 1250);
  const g = c.getContext('2d');
  g.fillStyle = '#e4dac6';
  g.fillRect(0, 0, 900, 1250);
  const photos = collection.chapters[0].photos;
  const panorama = await loadImage(photoSrc(photos[1] || photos[0]));
  drawCover(g, panorama, 64, 432, 732, 187);
  g.fillStyle = 'rgba(32,18,8,.24)';
  g.fillRect(64, 432, 732, 187);
  g.strokeStyle = '#ab9679';
  g.setLineDash([9, 6]);
  g.strokeRect(26, 12, 855, 1226);
  g.fillStyle = '#9f3422';
  g.font = `600 46px ${HAND}`;
  g.fillText(`50mm  ·  f/2.8  ·  ${collection.date}`, 66, 731);
  grain(g, 900, 1250, 26000, 0.085, 49);
  return toTexture(c);
}

export function makeTapeTexture(collection) {
  const c = canvas(768, 416);
  const g = c.getContext('2d');
  const base = TAPE_COLORS[collection.accent] || TAPE_COLORS.yellow;
  const rnd = mulberry32(collection.id.length + 31);
  g.save();
  g.scale(1, 416 / 256);
  g.beginPath();
  const steps = 16;
  g.moveTo(20 + (rnd() - 0.5) * 10, 10);
  for (let i = 1; i <= steps; i++) {
    const y = 10 + (236 * i) / steps;
    g.lineTo(20 + (rnd() - 0.5) * 14, y);
  }
  for (let i = steps; i >= 0; i--) {
    const y = 10 + (236 * i) / steps;
    g.lineTo(748 + (rnd() - 0.5) * 14, y);
  }
  g.closePath();
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, base);
  grad.addColorStop(0.55, base);
  grad.addColorStop(1, '#d9bf68');
  g.fillStyle = base;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = grad;
  g.globalAlpha = 0.35;
  g.fillRect(0, 0, 768, 256);
  g.globalAlpha = 1;
  grain(g, 768, 256, 13000, 0.09, 23);
  g.restore();
  g.restore();
  g.fillStyle = '#211a12';
  g.textAlign = 'center';
  const title = collection.label || (collection.custom ? collection.shortTitle : collection.latin);
  const size = fitFont(g, title, 657, 285, 700, HAND, 48);
  g.font = `700 ${size}px ${HAND}`;
  g.fillText(title, 375, 293, 656);
  g.font = `700 34px ${TYPE}`;
  g.fillText('p h o t o s', 585, 84);
  return toTexture(c);
}

export function makeNoteTexture(collection) {
  const c = canvas(992, 400);
  const g = c.getContext('2d');
  g.fillStyle = '#fbf8f1';
  g.fillRect(0, 0, 992, 400);
  grain(g, 992, 400, 1800, 0.04, 17);

  g.fillStyle = '#7b6c58';
  g.font = `700 26px ${TYPE}`;
  g.fillText('a book of', 44, 62);
  g.font = `600 30px ${HAND}`;
  const latin = collection.latin || 'travel';
  const lw = Math.max(120, g.measureText(latin).width + 40);
  g.fillText(latin, 168 + 20, 64);
  g.strokeStyle = '#b9a88f';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(178, 78);
  g.lineTo(178 + lw, 78);
  g.stroke();
  g.fillStyle = '#7b6c58';
  g.font = `400 21px ${TYPE}`;
  g.fillText('light', 178 + lw + 14, 62);

  g.fillStyle = '#2a2218';
  g.font = `700 81px ${TYPE}`;
  g.fillText('Photo', 42, 190);
  g.fillText('Journal', 42, 270);

  const total = collection.chapters.reduce((n, ch) => n + ch.photos.length, 0);
  const lines = [
    ['主题', collection.shortTitle || collection.title],
    ['地点', collection.location],
    ['时间', `${collection.date} · ${total} 张`],
  ];
  lines.forEach(([label, value], i) => {
    const y = 142 + i * 79;
    g.fillStyle = '#302a26';
    g.font = `600 34px ${SANS}`;
    g.fillText('○', 398, y);
    g.font = `600 37px ${CJK}`;
    g.fillText(label, 443, y);
    const s = fitFont(g, value, 404, 43, 600, CJK, 14);
    g.font = `600 ${s}px ${CJK}`;
    g.fillText(value, 536, y, 404);
  });
  return toTexture(c);
}

export function makePocketTexture(collection) {
  const total = collection.chapters.reduce((n, ch) => n + ch.photos.length, 0);
  const c = canvas(1024, 160);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 160);
  grad.addColorStop(0, 'rgba(183,156,118,0.96)');
  grad.addColorStop(1, 'rgba(152,123,86,0.96)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 160);
  grain(g, 1024, 160, 1500, 0.07, 29);
  g.strokeStyle = 'rgba(255,255,255,0.24)';
  g.lineWidth = 3;
  g.setLineDash([12, 10]);
  g.beginPath();
  g.moveTo(22, 18);
  g.lineTo(1002, 18);
  g.stroke();
  g.setLineDash([]);
  cameraGlyph(g, 96, 92, 76, '#5b4630');
  g.fillStyle = '#6f5135';
  g.font = `600 98px ${HAND}`;
  g.textAlign = 'right';
  g.fillText(String(total), 980, 118);
  return toTexture(c);
}

export async function makeCoverPhotoTexture(photo) {
  const img = await loadImage(photoSrc(photo));
  const c = canvas(512, 448);
  const g = c.getContext('2d');
  g.fillStyle = '#fbf6ec';
  g.fillRect(0, 0, 512, 448);
  drawCover(g, img, 21, 18, 470, 412);
  return toTexture(c);
}

export async function makeFilmPreviewTexture(collection) {
  const c = canvas(920, 200);
  const g = c.getContext('2d');
  g.fillStyle = '#241b14';
  g.fillRect(0, 0, 920, 200);
  const sheen = g.createLinearGradient(0, 0, 0, 200);
  sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
  sheen.addColorStop(0.4, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.2)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, 920, 200);

  g.fillStyle = 'rgba(241,231,212,0.92)';
  for (let x = 12; x < 920; x += 34) {
    roundRect(g, x, 11, 20, 10, 3);
    g.fill();
    roundRect(g, x, 179, 20, 10, 3);
    g.fill();
  }

  const covers = collection.chapters.map((ch) => ch.photos[0]);
  while (covers.length < 4 && covers.length) covers.push(covers[covers.length % collection.chapters.length]);
  const imgs = await Promise.all(covers.slice(0, 4).map((p) => loadImage(photoSrc(p))));
  const fw = 214;
  const fh = 138;
  imgs.forEach((img, i) => {
    const x = 17 + i * (fw + 8);
    drawCover(g, img, x, 31, fw, fh);
  });
  return toTexture(c);
}

/* ---------- chapter cards ---------- */

export async function makeCardTexture(collection, chapter) {
  const img = await loadImage(photoSrc(chapter.photos[0]));
  const c = canvas(600, 720);
  const g = c.getContext('2d');
  g.fillStyle = '#fdfbf6';
  g.fillRect(0, 0, 600, 720);
  grain(g, 600, 720, 1500, 0.035, 31);

  g.save();
  roundRect(g, 26, 22, 548, 564, 3);
  g.clip();
  drawCover(g, img, 26, 22, 548, 564);
  g.restore();

  cameraGlyph(g, 86, 646, 46, '#3a2f23');
  g.fillStyle = '#2a2218';
  const titleSize = fitFont(g, chapter.title, 320, 45, 700, CJK, 24);
  g.font = `700 ${titleSize}px ${CJK}`;
  g.fillText(chapter.title, 153, 647);

  const sub = `${chapter.latin.toUpperCase()} · 01–${String(chapter.photos.length).padStart(2, '0')}`;
  g.fillStyle = '#8d806d';
  const subSize = fitFont(g, sub, 320, 24, 400, TYPE, 11);
  g.font = `400 ${subSize}px ${TYPE}`;
  g.fillText(sub, 153, 680);

  g.fillStyle = '#b3a691';
  g.font = `700 24px ${TYPE}`;
  g.textAlign = 'right';
  g.fillText(String(collection.chapters.indexOf(chapter) + 1).padStart(2, '0'), 570, 684);
  return toTexture(c);
}

/* ---------- canister ---------- */

function drawCanisterTile(g, x, w, h, collection) {
  const total = collection.chapters.reduce((n, ch) => n + ch.photos.length, 0);
  g.save();
  g.beginPath();
  g.rect(x, 0, w, h);
  g.clip();

  const yGrad = g.createLinearGradient(0, 0, 0, h);
  yGrad.addColorStop(0, '#f8cf22');
  yGrad.addColorStop(0.55, '#f2c016');
  yGrad.addColorStop(0.62, '#eeb90f');
  g.fillStyle = yGrad;
  g.fillRect(x, 0, w, h);

  const redTop = h * 0.635;
  const rGrad = g.createLinearGradient(0, redTop, 0, h);
  rGrad.addColorStop(0, '#d9272d');
  rGrad.addColorStop(1, '#bc1c24');
  g.fillStyle = rGrad;
  g.fillRect(x, redTop, w, h - redTop);

  // brand
  g.save();
  g.translate(x + w / 2, h * 0.24);
  g.transform(1, 0, -0.2, 1, 0, 0);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#cf2028';
  const code = collection.filmCode || 'TRAVEL';
  const brandSize = fitFont(g, code, w * 0.68, h * 0.27, 400, COND, 40);
  g.font = `400 ${brandSize}px ${COND}`;
  g.lineWidth = 6;
  g.strokeStyle = '#cf2028';
  g.strokeText(code, 0, -12);
  g.fillText(code, 0, -12);
  g.fillRect(-w/2, h*0.09, w, 8);
  g.fillStyle = '#1b1612';
  g.font = `400 ${h * 0.355}px ${COND}`;
  g.fillText(String(total), 30, h * 0.275);
  g.restore();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = `700 ${h * 0.125}px ${TYPE}`;
  g.fillText('35mm', x + w / 2, h * 0.76);
  g.font = `400 ${h * 0.066}px ${COND}`;
  g.fillText('COLOR NEGATIVE', x + w / 2, h * 0.865);
  g.fillStyle = '#ffcd12';
  g.fillRect(x, h * 0.92, w, 12);

  // DX mark
  g.fillStyle = '#1b1713';
  g.fillRect(x + w - 88, 26, 58, 42);
  g.fillStyle = '#f2c21a';
  g.font = `700 22px ${TYPE}`;
  g.fillText('DX', x + w - 59, 48);

  // cylindrical highlight / shade
  const shade = g.createLinearGradient(x, 0, x + w, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.22)');
  shade.addColorStop(0.14, 'rgba(0,0,0,0.04)');
  shade.addColorStop(0.29, 'rgba(255,255,255,0.02)');
  shade.addColorStop(0.315, 'rgba(255,255,255,0.52)');
  shade.addColorStop(0.34, 'rgba(255,255,255,0.04)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  shade.addColorStop(0.82, 'rgba(0,0,0,0.12)');
  shade.addColorStop(1, 'rgba(0,0,0,0.26)');
  g.fillStyle = shade;
  g.fillRect(x, 0, w, h);

  g.restore();
}

export function makeCanisterTexture(collection) {
  const c = canvas(1536, 668);
  const g = c.getContext('2d');
  const tileW = 768;
  const tileH = 668;
  // front of the cylinder shows the tile centered at x = 768
  for (const offset of [-384, 384, 1152]) {
    drawCanisterTile(g, offset, tileW, tileH, collection);
  }
  const tex = toTexture(c);
  return tex;
}

/* ---------- film strips ---------- */

const BIG_FILM = { frameW: 3.3, frameH: 2.2, band: 0.275, gap: 0.26, edgePad: 0.13 };
const PULL_FILM = { frameW: 0.92, frameH: 0.613, band: 0.078, gap: 0.09, edgePad: 0.045 };

export async function makeFilmStripTexture(
  photos,
  { big = false, maxWidth = 3960, leftPad = 0, rightPad = 0 } = {}
) {
  const dims = big ? BIG_FILM : PULL_FILM;
  const n = photos.length;
  const unitsW =
    leftPad + 2 * dims.edgePad + n * dims.frameW + Math.max(0, n - 1) * dims.gap + rightPad;
  const unitsH = 2 * dims.band + dims.frameH;
  let ppu = big ? 220 : 260;
  if (unitsW * ppu > maxWidth) ppu = maxWidth / unitsW;
  const fw = dims.frameW * ppu;
  const fh = dims.frameH * ppu;
  const band = dims.band * ppu;
  const gap = dims.gap * ppu;
  const edge = dims.edgePad * ppu;
  const padL = leftPad * ppu;
  const W = Math.round(unitsW * ppu);
  const H = Math.round(unitsH * ppu);

  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);

  // film base
  g.fillStyle = 'rgba(26,18,13,0.97)';
  g.fillRect(0, 0, W, H);
  const sheen = g.createLinearGradient(0, 0, 0, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.10)');
  sheen.addColorStop(0.25, 'rgba(255,255,255,0.015)');
  sheen.addColorStop(0.75, 'rgba(0,0,0,0.05)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, W, H);

  const imgs = await Promise.all(photos.map((p) => loadImage(photoSrc(p))));
  imgs.forEach((img, i) => {
    const x = edge + padL + i * (fw + gap);
    g.save();
    g.beginPath();
    g.rect(x, band, fw, fh);
    g.clip();
    drawCover(g, img, x, band, fw, fh);
    // slight inner shadow at frame edge
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    g.strokeRect(x + 1, band + 1, fw - 2, fh - 2);
    g.restore();
  });

  // perforations: punch transparent holes through the film base
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  const holeW = Math.max(6, fh * 0.09);
  const holeH = Math.max(4, band * 0.5);
  const step = holeW * 1.95;
  for (let x = 6; x < W; x += step) {
    roundRect(g, x, band / 2 - holeH / 2, holeW, holeH, holeH * 0.32);
    g.fill();
    roundRect(g, x, H - band / 2 - holeH / 2, holeW, holeH, holeH * 0.32);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  const texture = toTexture(c);
  return {
    texture,
    width: unitsW,
    height: unitsH,
    frameW: dims.frameW,
    frameH: dims.frameH,
    band: dims.band,
    gap: dims.gap,
    edgePad: dims.edgePad,
    leftPad,
    rightPad,
    frameCenterX(i) {
      return (
        -unitsW / 2 +
        leftPad +
        dims.edgePad +
        dims.frameW / 2 +
        i * (dims.frameW + dims.gap)
      );
    },
  };
}

export function makePullTabTexture() {
  const c = canvas(360, 264);
  const g = c.getContext('2d');
  g.fillStyle = '#211a15';
  g.fillRect(0, 0, 360, 264);
  const sheen = g.createLinearGradient(0, 0, 0, 264);
  sheen.addColorStop(0, 'rgba(255,255,255,0.1)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, 360, 264);
  g.fillStyle = 'rgba(241,231,212,0.9)';
  for (let x = 14; x < 360; x += 38) {
    roundRect(g, x, 12, 22, 11, 3);
    g.fill();
    roundRect(g, x, 241, 22, 11, 3);
    g.fill();
  }
  g.fillStyle = '#f2e9d8';
  g.font = `400 96px ${COND}`;
  g.textBaseline = 'middle';
  g.fillText('PULL', 28, 138);
  g.strokeStyle = '#f2e9d8';
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.arc(296, 134, 30, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(282, 134);
  g.lineTo(312, 134);
  g.moveTo(301, 122);
  g.lineTo(313, 134);
  g.lineTo(301, 146);
  g.stroke();
  return toTexture(c);
}

export function makeSheenTexture() {
  const c = canvas(512, 680);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 680);
  const lg = g.createLinearGradient(0, 0, 512, 42);
  for (const [stop, alpha] of [[0,.85],[.04,.1],[.15,.02],[.7,0],[.86,.13],[.89,0],[.95,.06],[1,.85]]) {
    lg.addColorStop(stop, `rgba(255,255,255,${alpha})`);
  }
  g.fillStyle = lg;
  roundRect(g, 4, 4, 504, 672, 27);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,.9)';
  for (const i of [4, 9, 19, 24]) {
    roundRect(g, i, i, 512 - i*2, 680 - i*2, 31-i/2);
    g.lineWidth = i === 4 ? 3 : 1.6;
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,.65)';
  for (const y of [183, 248, 436, 504]) g.fillRect(468, y, 38, 1.5);
  return toTexture(c);
}

export function makeAddTileTexture() {
  const c = canvas(768, 1000);
  const g = c.getContext('2d');
  g.fillStyle = '#f6f3ec';
  g.fillRect(0, 0, 768, 1000);
  grain(g, 768, 1000, 2600, 0.05, 41);
  g.strokeStyle = '#b3a48b';
  g.lineWidth = 6;
  g.setLineDash([26, 20]);
  roundRect(g, 26, 26, 716, 948, 44);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#fffdf7';
  g.beginPath();
  g.arc(384, 430, 72, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#5d5142';
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(384, 396);
  g.lineTo(384, 464);
  g.moveTo(350, 430);
  g.lineTo(418, 430);
  g.stroke();
  g.fillStyle = '#4a3f31';
  g.textAlign = 'center';
  g.font = `400 54px ${CJK}`;
  g.fillText('新建收藏夹', 384, 606);
  g.fillStyle = '#8d806d';
  g.font = `400 28px ${TYPE}`;
  g.fillText('把新的主题收进来', 384, 666);
  return toTexture(c);
}

/* ---------- detail print ---------- */

export async function makeDetailTexture(photo, chapter, collection, index, total, credit) {
  const img = await loadImage(photoSrc(photo));
  const c = canvas(1600, 1360);
  const g = c.getContext('2d');
  g.fillStyle = '#fbf8f1';
  g.fillRect(0, 0, 1600, 1360);
  grain(g, 1600, 1360, 4200, 0.035, 53);

  g.save();
  roundRect(g, 50, 50, 1500, 1000, 4);
  g.clip();
  drawCover(g, img, 50, 50, 1500, 1000);
  g.restore();

  g.fillStyle = '#2a2218';
  g.textBaseline = 'alphabetic';
  const titleSize = fitFont(g, photo.title, 1150, 76, 400, CJK, 34);
  g.font = `400 ${titleSize}px ${CJK}`;
  g.fillText(photo.title, 66, 1152);

  g.fillStyle = '#9a8d7a';
  g.font = `400 28px ${TYPE}`;
  g.textAlign = 'right';
  g.fillText(`${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, 1534, 1152);
  g.textAlign = 'left';

  if (photo.note) {
    g.fillStyle = '#5a4d3d';
    const noteSize = fitFont(g, photo.note, 1400, 42, 400, CJK, 22);
    g.font = `400 ${noteSize}px ${CJK}`;
    g.fillText(photo.note, 66, 1220);
  }

  const meta = [photo.location || collection.location, photo.date || collection.date, chapter.title]
    .filter(Boolean)
    .join('  ·  ');
  g.fillStyle = '#8e806d';
  g.font = `400 26px ${TYPE}`;
  g.fillText(meta, 66, 1280);

  if (credit) {
    g.fillStyle = '#b3a691';
    g.font = `400 21px ${TYPE}`;
    const line = `Photo · ${credit.artist || 'Wikimedia Commons'} · ${credit.license || 'CC'}`;
    g.fillText(line.length > 96 ? `${line.slice(0, 94)}…` : line, 66, 1320);
  }
  return toTexture(c);
}

export function photoSrc(photo) {
  return photo?.url || photo?.src?.replace(/^\/photos\//, 'photos/') || '';
}
