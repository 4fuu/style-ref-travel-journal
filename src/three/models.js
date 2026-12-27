import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './textures.js';

const PAGE_TOP = 0.25;

/* ---------- shared materials ---------- */

const matWhite = new THREE.MeshStandardMaterial({ color: 0xfbf8f1, roughness: 0.93 });
const matWhiteSide = new THREE.MeshStandardMaterial({ color: 0xefe8da, roughness: 0.95 });
const matKraftSide = new THREE.MeshStandardMaterial({ color: 0xc2a780, roughness: 0.95 });
const matDarkFilm = new THREE.MeshStandardMaterial({ color: 0x1d1611, roughness: 0.5 });
const matRed = new THREE.MeshStandardMaterial({ color: 0xd6432b, roughness: 0.42 });
const matRedDark = new THREE.MeshStandardMaterial({ color: 0xb53520, roughness: 0.45 });
const matSilver = new THREE.MeshStandardMaterial({
  color: 0xd4d7d9,
  metalness: 0.92,
  roughness: 0.22,
  envMapIntensity: 1.3,
});
const matCap = new THREE.MeshStandardMaterial({
  color: 0x1c1a18,
  roughness: 0.32,
  metalness: 0.35,
  envMapIntensity: 0.9,
});
const matClearLid = new THREE.MeshPhysicalMaterial({
  color: 0xfafcff, transmission: 0.96, thickness: 0.045, ior: 1.48,
  roughness: 0.075, clearcoat: 0.28, clearcoatRoughness: 0.17,
});
const matClearTray = new THREE.MeshPhysicalMaterial({
  color: 0xf4f9fa,
  transparent: true,
  opacity: 0.22,
  roughness: 0.16,
  metalness: 0,
  clearcoat: 0.85,
  clearcoatRoughness: 0.12,
  envMapIntensity: 0.45,
  depthWrite: false,
});
const matClearRim = new THREE.MeshPhysicalMaterial({
  color: 0x665f59,
  roughness: 0.3,
  metalness: 0,
  transparent: true,
  opacity: 0.49,
  clearcoat: 0.8,
  clearcoatRoughness: 0.2,
  envMapIntensity: 0.6,
  depthWrite: false,
});
const matPlasticFrame = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.52,
  roughness: 0.14,
  metalness: 0,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
  envMapIntensity: 0.75,
  depthWrite: false,
  side: THREE.DoubleSide,
});

/* ---------- helpers ---------- */

let shadowTexture;
function getShadowTexture() {
  if (shadowTexture) return shadowTexture;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#271708';
  g.filter = 'blur(14px)';
  g.fillRect(34, 34, 188, 188);
  shadowTexture = new THREE.CanvasTexture(c);
  return shadowTexture;
}

export function contactShadow(w, d, opacity = 0.55) {
  const mat = new THREE.MeshBasicMaterial({
    map: getShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  mesh.renderOrder = 1;
  return mesh;
}

function boxWithTop(w, h, d, topMat, sideMat) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function flatPlane(w, h, material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function tubeFromPoints(points, radius, material, segments = 140, tubular = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, segments, radius, tubular, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function hitMesh(geometry, action, data = {}) {
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.userData.action = action;
  Object.assign(mesh.userData, data);
  return mesh;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function frameGeometry(wOuter, hOuter, rOuter, wInner, hInner, rInner, depth = 0.05) {
  const outer = roundedRectShape(wOuter, hOuter, rOuter);
  outer.holes.push(roundedRectShape(wInner, hInner, rInner));
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/* ---------- binder ---------- */

export async function buildBinder(collection) {
  const group = new THREE.Group();
  const parts = {};

  // clear tray
  const tray = new THREE.Mesh(new RoundedBoxGeometry(2.62, 0.16, 3.42, 4, 0.16), matClearTray);
  tray.position.y = 0.08;
  tray.receiveShadow = true;
  group.add(tray);

  // frosted plastic frame around the page
  const trayFrame = new THREE.Mesh(
    frameGeometry(2.64, 3.44, 0.19, 2.42, 3.22, 0.12, 0.07),
    matPlasticFrame
  );
  trayFrame.position.y = 0.13;
  group.add(trayFrame);

  // kraft page
  const pageMat = new THREE.MeshStandardMaterial({
    map: TX.makeKraftTexture(),
    roughness: 0.95,
  });
  const page = new THREE.Mesh(new RoundedBoxGeometry(2.42, 0.05, 3.22, 3, 0.06), pageMat);
  page.position.y = 0.145;
  page.castShadow = true;
  page.receiveShadow = true;
  group.add(page);

  const hinge = new THREE.Group();
  hinge.position.set(-1.34, 0.25, 0);
  group.add(hinge);
  const cover = new THREE.Group();
  cover.position.copy(hinge.position).negate();
  hinge.add(cover);
  parts.hinge = hinge;
  for (const z of [-1.24, 0, 1.24]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 24), matSilver);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = z;
    hinge.add(barrel);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.22), matSilver);
    leaf.position.set(0.025, 0.06, z);
    hinge.add(leaf);
    const anchor = leaf.clone();
    anchor.position.set(-1.305, 0.19, z);
    group.add(anchor);
  }
  const paper = new THREE.MeshStandardMaterial({ map: TX.makeInsertTexture(collection), roughness: 0.94 });
  const book = boxWithTop(2.26, 0.07, 3.14, paper, matWhiteSide);
  book.position.y = 0.21;
  group.add(book);
  const binding = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.085, 3.14, 3, 0.02), matWhiteSide);
  binding.position.set(-1.09, 0.207, 0);
  group.add(binding);
  const turnHit = hitMesh(new THREE.BoxGeometry(0.8, 0.22, 3.4), 'cover');
  turnHit.position.set(0.97, 0.32, 0);
  cover.add(turnHit);
  parts.turnHit = turnHit;

  const cards = await Promise.all(collection.chapters.map((chapter, i) => buildCard(collection, chapter, i)));
  const slots = [[-0.51, -0.48, 0.16], [0.51, -0.84, -0.13], [-0.25, 0.04, -0.19], [0.55, -0.01, 0.12]];
  const spacing = 0.04 / Math.max(4, cards.length);
  const thickness = spacing / 0.09;
  cards.forEach((card, i) => {
    const [x, z, angle] = slots[i % slots.length];
    const scale = 0.54;
    const y = PAGE_TOP + 0.054 + i * spacing;
    card.userData.packed = { x, y, z, angle, scale, thickness, vx: 0, vz: 0, spin: 0 };
    card.position.set(x, y, z);
    card.rotation.y = angle;
    card.scale.set(scale, thickness, scale);
    group.add(card);
  });
  parts.cards = cards;

  // tape label
  const tapeTex = TX.makeTapeTexture(collection);
  const tapeMat = new THREE.MeshStandardMaterial({
    map: tapeTex,
    alphaTest: 0.4,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const tapeWrap = new THREE.Group();
  const tape = flatPlane(1.54, 0.84, tapeMat);
  tape.position.y = PAGE_TOP;
  tape.castShadow = true;
  tapeWrap.add(tape);
  tapeWrap.position.set(-0.5, 0, -1.28);
  tapeWrap.scale.set(0.76, 1, 0.63);
  tapeWrap.rotation.y = 0.05;
  group.add(tapeWrap);

  // note card
  const noteTex = TX.makeNoteTexture(collection);
  const noteMat = new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.93 });
  const note = boxWithTop(2.04, 0.018, 0.89, noteMat, matWhiteSide);
  note.userData.action = 'edit-cover';
  parts.note = note;
  note.position.set(-0.065, PAGE_TOP + 0.03, 1.02);
  note.rotation.y = -0.047;
  group.add(note);
  const noteShadow = contactShadow(2.8, 1.27, 0.46);
  noteShadow.position.set(-0.04, PAGE_TOP, 1.06);
  noteShadow.rotation.order = 'YXZ';
  noteShadow.rotation.y = note.rotation.y;
  group.add(noteShadow);

  // paperclip
  const clipPts = [
    [0.40, 0, 0.46],
    [0.39, 0, 0.68],
    [0.45, 0, 0.78],
    [0.54, 0, 0.76],
    [0.58, 0, 0.62],
    [0.56, 0, 0.46],
    [0.48, 0, 0.40],
    [0.37, 0, 0.44],
    [0.34, 0, 0.66],
    [0.39, 0, 0.82],
    [0.52, 0, 0.86],
    [0.62, 0, 0.74],
    [0.63, 0, 0.52],
  ];
  const clip = tubeFromPoints(clipPts, 0.016, matSilver, 100, 8);
  clip.scale.set(0.38, 0.3, 0.69);
  clip.rotation.y = -0.28;
  clip.position.set(0.73, PAGE_TOP + 0.044, 0.255);
  group.add(clip);

  // pocket
  const pocketTex = TX.makePocketTexture(collection);
  const pocketMat = new THREE.MeshStandardMaterial({ map: pocketTex, roughness: 0.9 });
  const pocket = boxWithTop(2.18, 0.025, 0.3, pocketMat, matKraftSide);
  pocket.position.set(0, 0.257, 1.36);
  group.add(pocket);

  // red elastic band
  const band = new THREE.Group();
  band.position.set(-1.29, 0.46, 0.038);
  const cord = tubeFromPoints(cordPoints(0, 0), 0.018, matRed, 96, 8);
  band.add(cord);
  group.add(band);
  parts.band = band;

  const spine = new THREE.Mesh(new RoundedBoxGeometry(0.022, 0.022, 3.1, 2, 0.01), matRedDark);
  spine.position.set(-1.247, 0.23, 0);
  group.add(spine);
  const clasp = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.072, 0.34, 5, 0.036), new THREE.MeshStandardMaterial({color: 0x49352c}));
  clasp.position.set(1.16, 0.407, 0.038);
  clasp.castShadow = true;
  cover.add(clasp);
  const stitch = new THREE.Mesh(frameGeometry(0.36, 0.29, 0.06, 0.345, 0.275, 0.05, 0.005), matClearRim);
  stitch.position.set(1.16, 0.445, 0.038);
  cover.add(stitch);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 18), matRed);
  bead.position.copy(band.position);
  bead.castShadow = true;
  group.add(bead);
  const beadHit = hitMesh(new THREE.BoxGeometry(0.75, 0.32, 0.62), 'cord');
  beadHit.position.set(2.48, 0.12, 0);
  band.add(beadHit);
  parts.cordHit = beadHit;
  parts.stretch = 0;
  parts.setCord = (release, stretch = 0) => {
    parts.stretch = stretch;
    beadHit.position.x = 2.48 + stretch;
    const path = cord.geometry.parameters.path;
    cordPoints(release, stretch).forEach((p, i) => path.points[i].set(...p));
    path.updateArcLengths();
    // Keep the GPU buffers while the loop changes shape around the fixed bead.
    const next = new THREE.TubeGeometry(path, 96, 0.018, 8);
    for (const name of ['position', 'normal']) {
      const attr = cord.geometry.attributes[name];
      attr.array.set(next.attributes[name].array);
      attr.needsUpdate = true;
    }
    cord.geometry.computeBoundingSphere();
  };

  const lid = new THREE.Mesh(new RoundedBoxGeometry(2.52, 0.048, 3.32, 5, 0.024), matClearLid);
  lid.position.y = 0.37;
  cover.add(lid);

  const lidFrame = new THREE.Mesh(
    frameGeometry(2.68, 3.48, 0.15, 2.48, 3.28, 0.09, 0.046),
    matPlasticFrame
  );
  lidFrame.position.y = 0.37;
  cover.add(lidFrame);
  for (const inset of [0, 0.065]) {
    const w = 2.68 - 2 * inset;
    const rim = new THREE.Mesh(frameGeometry(w, w + 0.8, 0.15 - inset, w - 0.027, w + 0.773, 0.14 - inset, 0.018), matClearRim);
    rim.position.y = 0.395;
    cover.add(rim);
  }

  const sheen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.68, 3.48),
    new THREE.MeshBasicMaterial({
      map: TX.makeSheenTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    })
  );
  sheen.rotation.x = -Math.PI / 2;
  sheen.position.y = 0.397;
  sheen.renderOrder = 4;
  cover.add(sheen);

  // hit area for opening the binder
  const binderHit = hitMesh(new THREE.BoxGeometry(2.72, 0.24, 3.52), 'binder');
  binderHit.position.y = 0.12;
  group.add(binderHit);
  parts.binderHit = binderHit;

  // soft contact shadow
  const shadow = contactShadow(3.62, 4.68, 0.44);
  shadow.position.set(0.065, 0.004, 0.06);
  group.add(shadow);
  const lidShadow = contactShadow(3.62, 4.68, 0.12);
  lidShadow.position.set(-2.62, 0.004, 0.06);
  lidShadow.visible = false;
  group.add(lidShadow);
  parts.setTurn = (angle) => {
    hinge.rotation.z = angle;
    const spread = Math.max(0, -Math.cos(angle));
    lidShadow.visible = spread > 0;
    lidShadow.material.opacity = 0.12 * spread ** 5;
    sheen.position.y = 0.37 + (angle > Math.PI / 2 ? -0.027 : 0.027);
    band.scale.y = 1 - 0.92 * spread;
    band.position.y = 0.46 - 0.39 * spread;
    bead.position.y = band.position.y;
    binderHit.scale.x = 1 + spread;
    binderHit.position.x = -1.34 * spread;
  };

  group.userData = { collectionId: collection.id, parts, kind: 'binder' };
  return { group, parts };
}

/* ---------- canister ---------- */

export function buildCanister(collection, scale = 1) {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  const label = TX.makeCanisterTexture(collection);
  const bodyMat = new THREE.MeshPhysicalMaterial({
    map: label,
    roughness: 0.44,
    metalness: 0,
    clearcoat: 0.32,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.85,
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 72, 1, true), bodyMat);
  body.position.y = 0.575;
  body.rotation.y = Math.PI;
  body.castShadow = true;
  body.receiveShadow = true;
  inner.add(body);

  const baseRim = new THREE.Mesh(new THREE.CylinderGeometry(0.432, 0.432, 0.055, 72), matCap);
  baseRim.position.y = 0.0275;
  baseRim.castShadow = true;
  inner.add(baseRim);
  const topRim = baseRim.clone();
  topRim.position.y = 1.13;
  inner.add(topRim);
  const outlet = new THREE.Mesh(new RoundedBoxGeometry(0.085, 1.08, 0.09, 3, 0.018), matCap);
  outlet.position.set(0.402, 0.575, -0.03);
  inner.add(outlet);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.28, 0.15, 56), matCap);
  cap.position.y = 1.15 + 0.075;
  cap.castShadow = true;
  cap.receiveShadow = true;
  inner.add(cap);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.135, 0.08, 40), matCap);
  knob.position.y = 1.15 + 0.15 + 0.04;
  knob.castShadow = true;
  inner.add(knob);

  // lay the canister on its side: cap points to -Z (top of screen), label faces up
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.42;
  group.add(inner);

  const shadow = contactShadow(1.14, 1.56, 0.52);
  shadow.position.set(0.045, 0.006 / scale, -0.54);
  group.add(shadow);

  const hit = hitMesh(new THREE.BoxGeometry(0.86, 0.84, 1.5), 'canister');
  hit.position.set(0, 0.42, -0.62);
  group.add(hit);
  group.scale.setScalar(scale);
  group.userData = { kind: 'canister', radius: 0.42 * scale, hit };
  return group;
}

/* ---------- chapter card ---------- */

async function buildCard(collection, chapter, index) {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);

  const tex = await TX.makeCardTexture(collection, chapter);
  const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78 });

  const card = boxWithTop(1.42, 0.05, 2.05, topMat, matWhiteSide);
  card.position.y = 0.016;
  inner.add(card);

  const backing = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.02, 2.05), matWhite);
  backing.position.set(0.035, -0.02, 0.04);
  backing.rotation.y = THREE.MathUtils.degToRad(1.6);
  backing.castShadow = true;
  backing.receiveShadow = true;
  inner.add(backing);

  const shadow = contactShadow(1.98, 2.84, 0.38);
  shadow.position.set(0.06, -0.027, 0.07);
  inner.add(shadow);

  const hit = hitMesh(new THREE.BoxGeometry(1.42, 0.4, 2.05), 'chapter', {
    chapterIndex: index,
  });
  hit.position.y = 0.12;
  inner.add(hit);

  root.userData = { kind: 'card', inner, hit, chapterIndex: index };
  return root;
}

/* ---------- add collection tile ---------- */

export function buildAddTile() {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);

  const tex = TX.makeAddTileTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94 });
  const box = new THREE.Mesh(new RoundedBoxGeometry(2.46, 0.06, 3.26, 4, 0.14), mat);
  box.position.y = 0.03;
  box.castShadow = true;
  box.receiveShadow = true;
  inner.add(box);

  const shadow = contactShadow(3.1, 3.9, 0.4);
  shadow.position.y = 0.002;
  inner.add(shadow);

  const hit = hitMesh(new THREE.BoxGeometry(2.5, 0.5, 3.3), 'new-collection');
  hit.position.y = 0.2;
  inner.add(hit);

  root.userData = { kind: 'add-tile', inner, hit };
  return root;
}

/* ---------- pull film assembly ---------- */

export async function buildPullAssembly(flatPhotos) {
  const frames = flatPhotos.slice(0, 6);
  // the leader (tab) is the right end of the strip, so the first photo sits next to it
  const displayFrames = [...frames].reverse();
  const meta = await TX.makeFilmStripTexture(
    displayFrames.map((f) => f.photo),
    { big: false, leftPad: 0.2 }
  );
  const stripMat = new THREE.MeshStandardMaterial({
    map: meta.texture,
    alphaTest: 0.15,
    roughness: 0.76,
    side: THREE.DoubleSide,
  });

  const group = new THREE.Group();
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(meta.width, meta.height), stripMat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.42;
  strip.castShadow = true;
  strip.receiveShadow = true;
  group.add(strip);

  const tabTex = TX.makePullTabTexture();
  const tabTop = new THREE.MeshStandardMaterial({ map: tabTex, roughness: 0.5 });
  const tabW = 0.6;
  const tab = boxWithTop(tabW, 0.035, 0.44, tabTop, matDarkFilm);
  tab.position.set(meta.width / 2 + tabW / 2 - 0.02, 0.42, -0.14);
  group.add(tab);

  const tabHit = hitMesh(new THREE.BoxGeometry(0.9, 0.4, 0.72), 'pull');
  tabHit.position.copy(tab.position);
  group.add(tabHit);

  // frame hit areas (only meaningful once pulled out)
  const frameHits = displayFrames.map((f, i) => {
    const x = meta.frameCenterX(i);
    const hit = hitMesh(new THREE.BoxGeometry(meta.frameW, 0.16, meta.frameH), 'pull-frame', {
      chapterIndex: f.ci,
      photoIndex: f.pi,
      frameIndex: i,
    });
    hit.position.set(x, 0.5, 0);
    group.add(hit);
    return hit;
  });

  const restX = 0.4 - meta.width / 2;
  group.position.z = -0.575;
  group.userData = {
    kind: 'pull',
    meta,
    frames: displayFrames,
    maxExtension: meta.width - meta.leftPad,
    setExtension(value) {
      const extension = THREE.MathUtils.clamp(value, 0, this.maxExtension);
      group.position.x = restX + extension;
      const length = extension + meta.leftPad;
      strip.scale.x = meta.texture.repeat.x = length / meta.width;
      strip.position.x = (meta.width - length) / 2;
      meta.texture.offset.x = 1 - meta.texture.repeat.x;
      return extension;
    },
    tabX: meta.width / 2 + tabW / 2,
    tab,
    tabHit,
    strip,
    frameHits,
  };
  group.userData.setExtension(0);
  return group;
}

// Both ends stay on the bead. Lift the tip as it clears the lid, then let
// the two strands spread apart and drop onto the desk left of the spine.
function cordPoints(release, stretch) {
  const t = Math.min(release, 1);
  const lift = Math.sin(Math.PI * t);
  const x = (2.65 + stretch) * (1 - t) - 1.6 * release;
  const y = 0.94 * lift - 0.42 * t * t;
  const w = 0.019 + 0.35 * t + 0.26 * lift;
  return [
    [0, 0, 0], [0.42 * x, 0.52 * y, -0.8 * w], [0.76 * x, 0.9 * y, -w],
    [x - 0.04 + 0.12 * t, y, -0.68 * w], [x, y, 0],
    [x - 0.04 + 0.12 * t, y, 0.68 * w], [0.76 * x, 0.9 * y, w],
    [0.42 * x, 0.52 * y, 0.8 * w], [0, 0, 0],
  ];
}

/* ---------- film viewer strip ---------- */

export async function buildFilmStrip(chapterPhotos, clipX, targetX, frameIndex, height) {
  const meta = await TX.makeFilmStripTexture(chapterPhotos, {
    big: true,
    leftPad: targetX - clipX,
  });
  const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -clipX);
  const mat = new THREE.MeshStandardMaterial({
    map: meta.texture,
    alphaTest: 0.15,
    roughness: 0.78,
    color: 0xe5e5e5,
    side: THREE.DoubleSide,
    clippingPlanes: [clipPlane],
  });
  const group = new THREE.Group();
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(meta.width, meta.height), mat);
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = height;
  strip.receiveShadow = true;
  group.add(strip);

  const hit = hitMesh(new THREE.PlaneGeometry(meta.width, meta.height), 'film-strip');
  hit.rotation.x = -Math.PI / 2;
  hit.position.y = height;
  group.add(hit);

  group.position.set(targetX - meta.frameCenterX(frameIndex), 0, 0.1);
  group.userData = {
    kind: 'film-strip',
    meta,
    strip,
    hit,
    targetX,
    clipPlane,
    clipX,
    photos: chapterPhotos,
  };
  return group;
}

export function filmFrameFromLocalX(meta, localX) {
  const start = -meta.width / 2 + meta.leftPad + meta.edgePad;
  const step = meta.frameW + meta.gap;
  const i = Math.floor((localX - start) / step);
  const inFrame = localX >= start + i * step && localX <= start + i * step + meta.frameW;
  return { index: i, inFrame };
}

/* ---------- detail print ---------- */

export async function buildDetail(collection, chapter, photo, index, total, credit) {
  const root = new THREE.Group();
  const tex = await TX.makeDetailTexture(photo, chapter, collection, index, total, credit);
  const topMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.92 });
  const card = boxWithTop(6.2, 0.08, 5.26, topMat, sideMat);
  card.userData.action = 'print';
  card.position.y = 0.04;
  root.add(card);

  const tapeMatYellow = new THREE.MeshPhysicalMaterial({
    color: 0xf0d377,
    transparent: true,
    opacity: 0.78,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const tapeMatBlue = new THREE.MeshPhysicalMaterial({
    color: 0xb9d7e6,
    transparent: true,
    opacity: 0.78,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
  const tapeGeo = new THREE.BoxGeometry(1.2, 0.014, 0.32);
  const tapeL = new THREE.Mesh(tapeGeo, tapeMatYellow);
  tapeL.position.set(-2.55, 0.095, -2.1);
  tapeL.rotation.y = 0.65;
  root.add(tapeL);
  const tapeR = new THREE.Mesh(tapeGeo, tapeMatBlue);
  tapeR.position.set(2.55, 0.095, -2.1);
  tapeR.rotation.y = -0.65;
  root.add(tapeR);

  const shadow = contactShadow(7.2, 6.2, 0.62);
  shadow.position.set(0, -0.045, 0.06);
  root.add(shadow);

  root.position.set(0, 1.96, 0);
  root.rotation.y = 0.02;
  root.userData = { kind: 'detail', card, tapeL, tapeR };
  return root;
}

/* ---------- hit helpers ---------- */

export function setGroupHitAction(group, action) {
  group.traverse((o) => {
    if (o.userData && o.userData.action === undefined) return;
  });
}

export { matWhite, matRed, contactShadow as makeContactShadow };
