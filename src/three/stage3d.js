import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as TX from './textures.js';
import * as MD from './models.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

// Underdamped spring sampled in normalized time, with velocity in units/s.
function settle(from, to, velocity, duration, t) {
  if (t === 1) return to;
  const delta = from - to;
  return to + Math.exp(-7 * t) * (delta * Math.cos(8 * t) +
    (velocity * duration + 7 * delta) / 8 * Math.sin(8 * t));
}

class Tweens {
  constructor() {
    this.list = [];
  }
  add({ duration = 0.5, delay = 0, ease = easeOutCubic, onUpdate, onComplete }) {
    this.list.push({ t: -delay, duration, ease, onUpdate, onComplete });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const tw = this.list[i];
      if (!tw) continue; // A completion callback can switch views and clear the list.
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = tw.duration <= 0 ? 1 : clamp(tw.t / tw.duration, 0, 1);
      if (tw.onUpdate) tw.onUpdate(tw.ease(k), k);
      if (k >= 1) {
        this.list.splice(i, 1);
        if (tw.onComplete) tw.onComplete();
      }
    }
  }
  clear() {
    this.list.length = 0;
  }
}

const POSES = {
  shelf: { target: [0, 0, -0.45], offset: [0, 14.2, 3.15], fov: 34 },
  collectionClosed: { target: [0, 0.1, -0.1], offset: [0, 15.5, 1.6], fov: 18 },
  collectionOpen: { target: [0, 0.1, -0.08], offset: [0, 20.9, 2.1], fov: 18 },
  film: { target: [0, 1, 0.15], offset: [0, 28, 2.6], fov: 10.4 },
  detail: { target: [0, 2.6, 0.05], offset: [0, 12.2, 2.1], fov: 30 },
};

const FILM_CANISTER_X = -2.85;
const FILM_CANISTER_SCALE = 2.31;
const FILM_STRIP_Z = 0.15;
const FILM_TARGET_X = 0.68;
const OPEN_X = 1.34;
const DESK_X = -0.64;
const AJAR = 0.42;

export async function createStage3D({ canvas, onAction, getCredit }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  TX.setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xede7dc);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.22;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 240);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xe1d6ca, 0.85);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfffbf7, 2.05);
  key.position.set(-3.5, 11, -3.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -9.5;
  key.shadow.camera.right = 9.5;
  key.shadow.camera.top = 9.5;
  key.shadow.camera.bottom = -9.5;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 32;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 5;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe9ff, 0.35);
  fill.position.set(6, 6.5, 4.5);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffe4c2, 0.38);
  rim.position.set(1, 4.5, -8);
  scene.add(rim);

  // desk
  const deskMat = new THREE.MeshStandardMaterial({
    map: TX.makeDeskTexture(),
    roughness: 1,
    metalness: 0,
  });
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), deskMat);
  desk.rotation.x = -Math.PI / 2;
  desk.receiveShadow = true;
  scene.add(desk);

  const shelfGroup = new THREE.Group();
  const collectionGroup = new THREE.Group();
  const filmGroup = new THREE.Group();
  const detailGroup = new THREE.Group();
  for (const g of [shelfGroup, collectionGroup, filmGroup, detailGroup]) {
    g.visible = false;
    scene.add(g);
  }

  const detailDimMat = new THREE.MeshBasicMaterial({
    color: 0x2a231c,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const detailDim = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), detailDimMat);
  detailDim.rotation.x = -Math.PI / 2;
  detailDim.position.set(0, 2.3, 0);
  detailDim.visible = false;
  detailDim.renderOrder = 10;
  scene.add(detailDim);

  const tweens = new Tweens();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(0, 0);
  let lastTime = performance.now();
  let needsRender = true;

  const state = {
    mode: 'shelf',
    viewToken: 0,
    busy: false,
    shelfKey: null,
    shelfItems: [],
    shelfRows: 1,
    shelfCollections: [],
    collectionView: null,
    collectionOpened: false,
    unlatched: false,
    collectionCache: new Map(),
    film: null,
    detail: null,
    pullValue: 0,
    pullTween: null,
    drag: null,
    pendingClick: null,
    hoverItems: [],
    interactives: [],
    hovered: null,
    camState: { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 34 },
    camToken: 0,
    poseName: 'shelf',
    parallax: new THREE.Vector2(0, 0),
  };

  const camTargetScratch = new THREE.Vector3();

  function aspectFit() {
    const aspect = camera.aspect || 1.6;
    return Math.max(1, 1.6 / aspect);
  }

  function poseFor(name) {
    const aspect = camera.aspect || 1.6;
    if (name === 'shelf') {
      if (aspect < 0.85) {
        const base = POSES.shelf;
        const baseDist = Math.hypot(base.offset[1], base.offset[2]);
        const fit =
          7.2 /
          (baseDist * 2 * Math.tan(THREE.MathUtils.degToRad(base.fov / 2)) * aspect);
        return {
          target: [0, 0, -0.5],
          offset: base.offset,
          fov: base.fov,
          fit,
        };
      }
      if (state.shelfRows > 1) {
        const base = POSES.shelf;
        const mul = 1 + (state.shelfRows - 1) * 0.5;
        return {
          target: [base.target[0], base.target[1], base.target[2] - (state.shelfRows - 1) * 0.7],
          offset: [base.offset[0], base.offset[1] * mul, base.offset[2] * mul],
          fov: base.fov,
        };
      }
      return POSES.shelf;
    }
    if (name === 'collectionClosed' && aspect < 0.85) {
      const base = POSES.collectionClosed;
      const baseDist = Math.hypot(base.offset[1], base.offset[2]);
      const fit =
        4.9 /
        (baseDist * 2 * Math.tan(THREE.MathUtils.degToRad(base.fov / 2)) * aspect);
      return { target: base.target, offset: base.offset, fov: base.fov, fit };
    }
    return POSES[name];
  }

  function setPose(name, { instant = false, duration = 0.85 } = {}) {
    const pose = poseFor(name);
    if (name === 'film' || name === 'detail') key.position.set(-2, 11, -0.6);
    else key.position.set(-3.5, 11, -3.8);
    const fit = pose.fit ?? aspectFit();
    const target = new THREE.Vector3(...pose.target);
    const pos = new THREE.Vector3(
      pose.target[0] + pose.offset[0] * fit,
      pose.target[1] + pose.offset[1] * fit,
      pose.target[2] + pose.offset[2] * fit
    );
    state.poseName = name;
    const token = ++state.camToken;
    if (instant) {
      needsRender = true;
      state.camState.pos.copy(pos);
      state.camState.target.copy(target);
      state.camState.fov = pose.fov;
      return;
    }
    const fromPos = state.camState.pos.clone();
    const fromTarget = state.camState.target.clone();
    const fromFov = state.camState.fov;
    tweens.add({
      duration,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        if (token !== state.camToken) return;
        state.camState.pos.lerpVectors(fromPos, pos, t);
        state.camState.target.lerpVectors(fromTarget, target, t);
        state.camState.fov = lerp(fromFov, pose.fov, t);
      },
    });
  }

  function resize() {
    needsRender = true;
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setDrawingBufferSize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (state.poseName) setPose(state.poseName, { instant: true });
  }

  function disposeGroup(root) {
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    root.removeFromParent();
  }

  function hideAllGroups() {
    if (state.pendingClick?.moved) finishMove(state.pendingClick);
    for (const card of sliding) {
      const p = card.userData.packed;
      card.position.set(p.x, p.y, p.z);
      card.rotation.y = p.angle;
      p.vx = p.vz = p.spin = 0;
    }
    sliding.clear();
    state.viewToken++;
    tweens.clear();
    state.pullTween = null;
    state.drag = state.pendingClick = null;
    state.interactives = [];
    state.hoverItems = [];
    shelfGroup.visible = false;
    collectionGroup.visible = false;
    filmGroup.visible = false;
    detailGroup.visible = false;
    detailDim.visible = false;
    detailDimMat.opacity = 0;
    disposeDetail();
  }

  /* ================= shelf ================= */

  async function ensureShelf(collections, token) {
    const key = collections.map((c) => c.id).join('|');
    if (state.shelfKey === key && state.shelfItems.length) {
      state.shelfCollections = collections;
      return;
    }
    state.shelfKey = key;
    state.shelfCollections = collections;
    for (const item of state.shelfItems) {
      disposeGroup(item.root);
    }
    state.shelfItems = [];
    while (shelfGroup.children.length) shelfGroup.remove(shelfGroup.children[0]);

    const total = collections.length + 1;
    const portrait = camera.aspect < 0.85;
    const cols = portrait ? Math.min(2, total) : Math.min(4, total);
    const rows = Math.ceil(total / cols);
    state.shelfRows = rows;
    const spacingX = portrait ? 3.2 : 3.25;
    const spacingZ = portrait ? 4.0 : 4.1;

    const entries = [];
    for (let i = 0; i < collections.length; i++) {
      const built = await MD.buildBinder(collections[i]);
      entries.push({ kind: 'binder', collection: collections[i], group: built.group, parts: built.parts });
      if (token !== state.viewToken) {
        entries.forEach(entry => disposeGroup(entry.group));
        return;
      }
    }
    entries.push({ kind: 'add', group: MD.buildAddTile() });

    entries.forEach((entry, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const inRow = Math.min(cols, total - row * cols);
      const x = (col - (inRow - 1) / 2) * spacingX;
      const z = (row - (rows - 1) / 2) * spacingZ;
      const rot = [-0.045, 0.032, -0.022, 0.042, -0.03, 0.026][i % 6];

      const root = new THREE.Group();
      root.position.set(x, 0, z);
      root.rotation.y = rot;
      let inner;
      let hit;
      if (entry.kind === 'binder') {
        inner = entry.group;
        hit = entry.parts.binderHit;
      } else {
        inner = entry.group;
        hit = entry.group.userData.hit;
      }
      inner.scale.setScalar(0.9);
      root.add(inner);
      shelfGroup.add(root);

      const item = {
        root,
        inner,
        hit,
        kind: entry.kind,
        collectionId: entry.collection?.id,
        baseRot: rot,
        home: { x, z },
        hover: 0,
        hoverTarget: 0,
        index: i,
        apply(h) {
          inner.position.y = h * 0.1;
          inner.rotation.y = -rot * h * 0.75;
        },
      };
      state.shelfItems.push(item);
    });
  }

  function animateShelfIn() {
    state.shelfItems.forEach((item, i) => {
      item.root.scale.setScalar(0.97);
      item.root.rotation.y = item.baseRot + 0.05;
      item.inner.position.y = 0;
      item.inner.rotation.y = 0;
      item.hover = 0;
      item.hoverTarget = 0;
      tweens.add({
        duration: 0.5,
        delay: 0.02 + i * 0.05,
        ease: easeOutCubic,
        onUpdate: (t) => {
          const s = lerp(0.97, 1, t);
          item.root.scale.setScalar(s);
          item.root.rotation.y = lerp(item.baseRot + 0.05, item.baseRot, t);
        },
      });
    });
  }

  async function showShelf(collections) {
    state.mode = 'shelf';
    state.busy = false;
    hideAllGroups();
    shelfGroup.visible = true;
    state.poseName = 'shelf';
    const token = state.viewToken;
    await ensureShelf(collections, token);
    if (token !== state.viewToken) return;
    setPose('shelf', { instant: true });
    refreshInteractives();
    animateShelfIn();
  }

  /* ================= collection ================= */

  async function buildCollectionView(collection) {
    const root = new THREE.Group();

    const binder = await MD.buildBinder(collection);
    root.add(binder.group);

    const cards = binder.parts.cards;
    const count = collection.chapters.length;
    const cols = count <= 4 ? Math.min(count, 2) : Math.ceil(Math.sqrt(count * 1.25));
    const rows = Math.ceil(count / cols);
    const scale = Math.min(1, 3.65 / (cols * 1.74), 4.85 / (rows * 2.33));
    for (let i = 0; i < count; i++) {
      const card = cards[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, count - row * cols);
      const x = 2.63 + (col - (inRow - 1) / 2) * 1.74 * scale + (row % 2) * 0.12;
      const z = (row - (rows - 1) / 2) * 2.33 * scale + (col % 2) * 0.1;
      const rot = [0.106, -0.113, -0.052, 0.085][i % 4] * (count <= 4 ? 1 : 0.32);
      card.userData.home = { x, z, rot, scale };
    }

    const canisterScale = 1.02;
    const canisterHome = new THREE.Vector3(-4.04, 0.17, 2.43);
    const canister = MD.buildCanister(collection, canisterScale);
    canister.position.copy(canisterHome);
    canister.rotation.y = 0.2;
    root.add(canister);

    const flat = collection.chapters.flatMap((ch, ci) =>
      ch.photos.map((photo, pi) => ({ photo, ci, pi }))
    );
    const pull = await MD.buildPullAssembly(flat);
    canister.add(pull);

    return {
      collection,
      root,
      binder,
      cards,
      canister,
      canisterHome,
      canisterScale,
      pull,
    };
  }

  function ensureCollectionView(collection) {
    let view = state.collectionCache.get(collection.id);
    if (view) return view;
    return null;
  }

  function applyCollectionState(view, opened) {
    const { binder, cards, canister, canisterHome, canisterScale, pull } = view;
    const parts = binder.parts;
    binder.group.position.set(opened ? DESK_X : 0, 0, 0);
    binder.group.rotation.y = opened ? 0 : 0.052;
    parts.setTurn(opened ? Math.PI : 0);
    parts.setCord(opened ? 1 : 0);
    parts.cordHit.visible = !opened;

    cards.forEach((card) => {
      const { home, packed } = card.userData;
      if (opened) {
        view.root.add(card);
        card.position.set(home.x, 0.04, home.z);
        card.rotation.y = home.rot;
        card.scale.setScalar(home.scale);
      } else {
        binder.group.add(card);
        card.position.set(packed.x, packed.y, packed.z);
        card.rotation.y = packed.angle;
        card.scale.set(packed.scale, packed.thickness, packed.scale);
      }
      card.userData.inner.position.y = 0;
      card.userData.inner.rotation.y = 0;
      card.userData.inner.scale.setScalar(1);
    });

    canister.visible = opened;
    canister.position.copy(canisterHome);
    canister.rotation.y = 0.2;
    canister.scale.setScalar(canisterScale);

    pull.visible = opened;
    state.pullValue = 0;
    pull.userData.setExtension(0);
  }

  async function showCollection(collection, { opened = false } = {}) {
    const returning = opened && state.collectionOpened && state.collectionView?.collection === collection;
    state.mode = 'collection';
    state.busy = false;
    state.collectionOpened = opened;
    state.unlatched = false;
    hideAllGroups();
    collectionGroup.visible = true;

    let view = ensureCollectionView(collection);
    if (!view) {
      const token = state.viewToken;
      view = await buildCollectionView(collection);
      if (token !== state.viewToken) {
        disposeGroup(view.root);
        return;
      }
      state.collectionCache.set(collection.id, view);
    }
    if (state.collectionView && state.collectionView !== view) {
      state.collectionView.root.removeFromParent();
    }
    state.collectionView = view;
    if (!collectionGroup.children.includes(view.root)) {
      collectionGroup.add(view.root);
    }
    if (!returning) applyCollectionState(view, opened);
    setPose(opened ? 'collectionOpen' : 'collectionClosed', { instant: true });
    refreshInteractives();

    // gentle entrance
    view.root.scale.setScalar(0.965);
    view.root.position.y = -0.08;
    tweens.add({
      duration: 0.55,
      ease: easeOutCubic,
      onUpdate: (t) => {
        view.root.scale.setScalar(lerp(0.965, 1, t));
        view.root.position.y = lerp(-0.08, 0, t);
      },
    });
    if (opened) settleOpen();
  }

  function settleOpen() {
    const view = state.collectionView;
    if (!view) return;
    view.cards.forEach((card, i) => {
      card.userData.inner.position.y = 0;
      card.userData.inner.scale.setScalar(0.96);
      tweens.add({
        duration: 0.45,
        delay: 0.05 + i * 0.05,
        ease: easeOutBack,
        onUpdate: (t) => {
          card.userData.inner.scale.setScalar(lerp(0.96, 1, clamp(t, 0, 1.04)));
        },
      });
    });
  }

  function unlatchBinder() {
    const view = state.collectionView;
    if (!view || state.collectionOpened || state.unlatched || state.busy) return;
    state.busy = true;
    const { binder } = view;
    const parts = binder.parts;

    setPose('collectionOpen', { duration: 0.95 });

    // Center the spine before the cover swings left.
    const binderFromX = binder.group.position.x;
    const binderFromZ = binder.group.position.z;
    tweens.add({
      duration: 0.95,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        binder.group.position.x = lerp(binderFromX, OPEN_X, t);
        binder.group.position.z = lerp(binderFromZ, 0, t);
        binder.group.rotation.y = lerp(0.052, 0, t);
      },
    });

    const stretch = parts.stretch;
    parts.recoil = null;
    tweens.add({
      duration: 0.72,
      onUpdate: (_, k) => parts.setCord(settle(0, 1, 0, 0.72, k), stretch * (1 - k)),
    });
    parts.cordHit.visible = false;
    tweens.add({
      delay: 0.52,
      duration: 0.58,
      ease: easeOutBack,
      onUpdate: (t) => parts.setTurn(AJAR * t),
      onComplete: () => {
        state.unlatched = true;
        state.busy = false;
        refreshInteractives();
        onAction({ type: 'unlatched' });
      },
    });
  }

  function openBinder() {
    const { root, binder, cards, canister, canisterHome, canisterScale, pull } = state.collectionView;
    const { parts } = binder;
    state.busy = true;
    state.unlatched = false;
    state.collectionOpened = true;
    const start = parts.hinge.rotation.z;
    const turnTime = 0.32 + 0.55 * (1 - start / Math.PI);
    tweens.add({
      duration: turnTime,
      ease: easeInOutCubic,
      onUpdate: (t) => parts.setTurn(lerp(start, Math.PI, t)),
    });

    const from = binder.group.position.clone();
    const stride = Math.min(0.055, 0.25 / cards.length);
    tweens.add({
      delay: turnTime,
      duration: 0.62,
      onUpdate: (t) => {
        binder.group.position.x = lerp(from.x, DESK_X, t);
        binder.group.position.z = lerp(from.z, 0, t);
      },
    });
    cards.forEach((card, i) => {
      const { home, packed } = card.userData;
      sliding.delete(card);
      packed.vx = packed.vz = packed.spin = 0;
      const delay = (cards.length - 1 - i) * stride;
      const origin = card.position.clone();
      const angle = card.rotation.y;
      tweens.add({
        delay: turnTime + delay,
        duration: 0.62,
        ease: easeOutBack,
        onUpdate: (t, k) => {
          const travel = easeOutCubic(k);
          if (card.parent !== root) root.add(card);
          card.position.x = lerp(binder.group.position.x + origin.x, home.x, travel);
          card.position.z = lerp(binder.group.position.z + origin.z, home.z, travel);
          card.position.y = lerp(origin.y, 0.04, k) + Math.sin(Math.PI * k) * 0.65;
          card.rotation.y = lerp(angle, home.rot, travel);
          const size = lerp(packed.scale, home.scale, Math.min(t, 1.06));
          card.scale.set(size, lerp(packed.thickness, home.scale, k), size);
        },
      });
    });

    // canister slides in from the left
    canister.visible = true;
    canister.position.set(-6.5, 0.2, 1.6);
    canister.rotation.y = 0.55;
    canister.scale.setScalar(canisterScale * 0.88);
    tweens.add({
      duration: 0.85,
      delay: turnTime,
      ease: easeOutBack,
      onUpdate: (t, k) => {
        const e = easeOutCubic(k);
        canister.position.x = lerp(-6.5, canisterHome.x, e);
        canister.position.y = lerp(0.2, canisterHome.y, e) + Math.sin(Math.PI * k) * 0.14;
        canister.position.z = lerp(1.6, canisterHome.z, e);
        canister.rotation.y = lerp(0.55, 0.2, e);
        canister.scale.setScalar(lerp(canisterScale * 0.88, canisterScale, clamp(t, 0, 1.04)));
      },
    });

    pull.visible = true;
    state.pullValue = 0;
    pull.userData.setExtension(0);

    tweens.add({
      duration: 0.1,
      delay: turnTime + 0.8,
      onUpdate: () => {},
      onComplete: () => {
        state.busy = false;
        refreshInteractives();
      },
    });
  }

  function closeBinder(done) {
    const view = state.collectionView;
    if (state.busy) return;
    if (!view || (!state.collectionOpened && !state.unlatched)) {
      if (done) done();
      return;
    }
    state.busy = true;
    const peek = state.unlatched;
    state.unlatched = false;
    state.collectionOpened = false;
    state.drag = state.pendingClick = null;
    const { binder, cards, canister, canisterScale, pull } = view;
    const parts = binder.parts;
    const foldDelay = peek ? 0 : 0.55;
    const angle = parts.hinge.rotation.z;
    const foldDuration = peek ? 0.3 : 0.85;
    tweens.add({
      delay: foldDelay,
      duration: foldDuration,
      ease: easeInOutCubic,
      onUpdate: (t) => parts.setTurn(angle * (1 - t)),
    });

    const binderFrom = binder.group.position.clone();
    tweens.add({
      delay: foldDelay + foldDuration,
      duration: 0.85,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        binder.group.position.copy(binderFrom).multiplyScalar(1 - t);
        binder.group.rotation.y = 0.052 * t;
      },
    });

    cards.forEach((card, i) => {
      if (peek) return;
      const { packed } = card.userData;
      const fromX = card.position.x;
      const fromZ = card.position.z;
      const fromY = card.position.y;
      const fromRot = card.rotation.y;
      const fromScale = card.scale.x;
      card.userData.inner.position.y = 0;
      card.userData.inner.rotation.y = 0;
      tweens.add({
        duration: 0.4,
        delay: i * 0.15 / cards.length,
        ease: easeInOutCubic,
        onUpdate: (t) => {
          card.position.x = lerp(fromX, binderFrom.x + packed.x, t);
          card.position.z = lerp(fromZ, binderFrom.z + packed.z, t);
          card.position.y = lerp(fromY, packed.y, t) + Math.sin(Math.PI * t) * 0.55;
          card.rotation.y = lerp(fromRot, packed.angle, t);
          const size = lerp(fromScale, packed.scale, t);
          card.scale.set(size, lerp(fromScale, packed.thickness, t), size);
        },
        onComplete: () => {
          binder.group.add(card);
          card.position.set(packed.x, packed.y, packed.z);
        },
      });
    });

    // canister leaves to the left
    const cFrom = canister.position.clone();
    const cScaleFrom = canister.scale.x;
    tweens.add({
      duration: 0.55,
      delay: 0.08,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        canister.position.x = lerp(cFrom.x, -6.5, t);
        canister.position.y = lerp(cFrom.y, 0.2, t) + Math.sin(Math.PI * t) * 0.14;
        canister.position.z = lerp(cFrom.z, 1.6, t);
        canister.rotation.y = lerp(canister.rotation.y, 0.55, t * 0.5);
        canister.scale.setScalar(lerp(cScaleFrom, canisterScale * 0.88, t));
      },
      onComplete: () => {
        canister.visible = false;
      },
    });

    // cord and pull film rewind
    tweens.add({
      delay: foldDelay + foldDuration,
      duration: 0.85,
      ease: easeInOutCubic,
      onUpdate: (t) => parts.setCord(1 - t),
      onComplete: () => {
        parts.cordHit.visible = true;
        state.busy = false;
        refreshInteractives();
        if (done) done();
      },
    });
    if (state.pullTween) state.pullTween.dead = true;
    const pullFrom = state.pullValue;
    pull.visible = !peek;
    tweens.add({
      duration: 0.3,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        state.pullValue = lerp(pullFrom, 0, t);
        pull.userData.setExtension(state.pullValue);
      },
    });

    tweens.add({
      duration: foldDelay + foldDuration,
      onComplete: () => setPose('collectionClosed', { duration: 0.85 }),
    });
  }

  function setPullImmediate(v) {
    const view = state.collectionView;
    if (view?.pull) {
      state.pullValue = view.pull.userData.setExtension(v);
    }
  }

  function animatePullTo(value, velocity = 0) {
    const { meta, maxExtension } = state.collectionView.pull.userData;
    const pitch = meta.frameW + meta.gap;
    const projected = value + clamp(velocity * 0.12, -pitch, pitch);
    const target = clamp(Math.round(projected / pitch) * pitch, 0, maxExtension);
    const duration = 0.52;
    if (state.pullTween) {
      state.pullTween.dead = true;
      state.pullTween = null;
    }
    const from = state.pullValue;
    const tw = { dead: false };
    state.pullTween = tw;
    tweens.add({
      duration,
      onUpdate: (_, k) => {
        if (tw.dead) return;
        setPullImmediate(settle(from, target, velocity, duration, k));
      },
      onComplete: () => {
        if (state.pullTween === tw) state.pullTween = null;
        if (!tw.dead) setPullImmediate(target);
      },
    });
  }

  /* ================= film ================= */

  async function showFilm(collection, chapterIndex, frameIndex) {
    state.mode = 'film';
    state.busy = false;
    hideAllGroups();
    filmGroup.visible = true;
    filmGroup.position.set(0, 0, 0);
    while (filmGroup.children.length) {
      const child = filmGroup.children[0];
      if (child.userData.kind === 'film-strip') {
        child.userData.meta.texture.dispose();
      }
      disposeGroup(child);
    }

    const chapter = collection.chapters[chapterIndex];
    const canister = MD.buildCanister(collection, FILM_CANISTER_SCALE);
    canister.position.set(
      FILM_CANISTER_X,
      0,
      FILM_STRIP_Z + 0.575 * FILM_CANISTER_SCALE
    );
    filmGroup.add(canister);

    const slotX = FILM_CANISTER_X + canister.userData.radius;
    const stripGroup = await MD.buildFilmStrip(
      chapter.photos,
      FILM_CANISTER_X,
      FILM_TARGET_X,
      frameIndex,
      canister.userData.radius
    );
    stripGroup.position.z = FILM_STRIP_Z;
    filmGroup.add(stripGroup);

    state.film = {
      collection,
      chapterIndex,
      chapter,
      canister,
      stripGroup,
      meta: stripGroup.userData.meta,
      slotX,
      frameIndex,
      targetX: FILM_TARGET_X,
    };

    setPose('film', { instant: true });
    refreshInteractives();

    stripGroup.position.x += 0.45;
    goToFrame(frameIndex, { duration: 0.6, silent: true });
  }

  function nearestFilmIndex(stripX) {
    const film = state.film;
    if (!film) return 0;
    const n = film.chapter.photos.length;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(stripX + film.meta.frameCenterX(i) - film.targetX);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function goToFrame(index, { duration = 0.52, silent = false, velocity = 0 } = {}) {
    const film = state.film;
    if (!film || state.busy || state.drag) return;
    if (film.stripTween) film.stripTween.dead = true;
    const n = film.chapter.photos.length;
    index = clamp(index, 0, n - 1);
    const changed = index !== film.frameIndex;
    film.frameIndex = index;
    const targetX = film.targetX - film.meta.frameCenterX(index);
    const fromX = film.stripGroup.position.x;
    // Limit spring travel even when jumping many frames in a single step.
    const minX = Math.min(fromX, targetX) - 0.16;
    const maxX = Math.max(fromX, targetX) + 0.16;
    const tw = { dead: false };
    film.stripTween = tw;
    tweens.add({
      duration,
      onUpdate: (_, k) => {
        if (tw.dead) return;
        const x = settle(fromX, targetX, velocity, duration, k);
        film.stripGroup.position.x = clamp(x, minX, maxX);
      },
      onComplete: () => {
        if (film.stripTween === tw) film.stripTween = null;
        if (!tw.dead) film.stripGroup.position.x = targetX;
      },
    });
    if (!silent && changed) {
      onAction({ type: 'frame-change', index });
    }
  }

  function stepFrame(delta) {
    const film = state.film;
    if (!film) return;
    goToFrame(film.frameIndex + delta);
  }

  function closeFilm(done) {
    const film = state.film;
    if (!film) {
      if (done) done();
      return;
    }
    state.busy = true;
    state.drag = null;
    if (film.stripTween) film.stripTween.dead = true;
    const fromX = film.stripGroup.position.x;
    tweens.add({
      duration: 0.48,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        film.stripGroup.position.x = fromX - t * 1.4;
      },
      onComplete: () => {
        state.film = null;
        filmGroup.visible = false;
        while (filmGroup.children.length) {
          const child = filmGroup.children[0];
          if (child.userData.kind === 'film-strip') {
            child.userData.meta.texture.dispose();
          }
          disposeGroup(child);
        }
        state.busy = false;
        if (done) done();
      },
    });
  }

  /* ================= detail ================= */

  function disposeDetail() {
    if (!state.detail) return;
    const g = state.detail.group;
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m.map && m.map.isCanvasTexture) m.map.dispose();
        }
      }
    });
    g.removeFromParent();
    state.detail = null;
  }

  async function buildDetailFor(collection, chapterIndex, photoIndex) {
    const chapter = collection.chapters[chapterIndex];
    const photo = chapter.photos[photoIndex];
    const credit = getCredit ? getCredit(photo) : null;
    const group = await MD.buildDetail(
      collection,
      chapter,
      photo,
      photoIndex,
      chapter.photos.length,
      credit
    );
    return { group, chapterIndex, photoIndex };
  }

  async function showDetail(collection, chapterIndex, photoIndex) {
    state.mode = 'detail';
    const built = await buildDetailFor(collection, chapterIndex, photoIndex);
    disposeDetail();
    const { group } = built;
    state.detail = built;
    detailGroup.visible = true;
    detailGroup.add(group);

    detailDim.visible = true;
    const fromOp = detailDimMat.opacity;
    tweens.add({
      duration: 0.4,
      ease: easeOutCubic,
      onUpdate: (t) => {
        detailDimMat.opacity = lerp(fromOp, 0.92, t);
      },
    });

    group.scale.setScalar(0.92);
    group.position.set(0, 3, 0);
    group.rotation.set(0, -0.06, 0);
    tweens.add({
      duration: 0.6,
      ease: easeOutBack,
      onUpdate: (t, k) => {
        const e = easeOutCubic(k);
        group.position.y = lerp(3, 2.6, e);
        group.rotation.y = lerp(-0.06, 0.02, e);
        group.scale.setScalar(lerp(0.92, 1, clamp(t, 0, 1.03)));
      },
    });
    setPose('detail', { duration: 0.55 });
    refreshInteractives();
  }

  async function updateDetail(collection, chapterIndex, photoIndex) {
    const built = await buildDetailFor(collection, chapterIndex, photoIndex);
    disposeDetail();
    const { group } = built;
    state.detail = built;
    detailGroup.visible = true;
    detailGroup.add(group);
    refreshInteractives();
    group.position.set(0, 2.6, 0);
    group.rotation.set(0, 0.02, 0);
    group.scale.setScalar(0.96);
    tweens.add({
      duration: 0.35,
      ease: easeOutBack,
      onUpdate: (t) => {
        group.scale.setScalar(lerp(0.96, 1, clamp(t, 0, 1.02)));
        group.rotation.y = lerp(0.05, 0.02, t);
      },
    });
  }

  function hideDetail(done) {
    if (!state.detail) {
      if (done) done();
      return;
    }
    const g = state.detail.group;
    const fromY = g.position.y;
    const fromScale = g.scale.x;
    tweens.add({
      duration: 0.36,
      ease: easeInOutCubic,
      onUpdate: (t) => {
        g.position.y = lerp(fromY, 3, t);
        g.scale.setScalar(lerp(fromScale, 0.92, t));
        detailDimMat.opacity = lerp(0.92, 0, t);
      },
      onComplete: () => {
        detailDim.visible = false;
        detailDimMat.opacity = 0;
        disposeDetail();
        state.mode = 'film';
        setPose('film', { duration: 0.55 });
        refreshInteractives();
        if (done) done();
      },
    });
  }

  /* ================= interaction ================= */

  const movable = new Map();

  function refreshInteractives() {
    movable.clear();
    const items = [];
    state.hoverItems = [];
    if (state.mode === 'shelf') {
      for (const item of state.shelfItems) {
        items.push(item.hit);
        if (item.kind === 'binder') movable.set(item.hit, item.root);
        state.hoverItems.push(item);
      }
    } else if (state.mode === 'collection' && state.collectionView) {
      const view = state.collectionView;
      movable.set(view.binder.parts.binderHit, view.binder.group);
      items.push(view.binder.parts.binderHit);
      if (!state.unlatched) items.push(view.binder.parts.note);
      const { turnHit } = view.binder.parts;
      if (state.unlatched || state.collectionOpened) {
        turnHit.scale.x = state.unlatched ? 3.35 : 1;
        turnHit.position.x = state.unlatched ? 0 : 0.97;
        items.push(turnHit);
      }
      if (state.collectionOpened) {
        movable.set(view.canister.userData.hit, view.canister);
        items.push(view.canister.userData.hit);
        for (const card of view.cards) {
          const home = card.userData.home;
          const hit = card.userData.hit;
          items.push(hit);
          movable.set(hit, card);
          state.hoverItems.push({
            hit,
            hover: 0,
            hoverTarget: 0,
            apply(h) {
              card.userData.inner.position.y = h * 0.1;
              card.userData.inner.rotation.y = -home.rot * h * 0.7;
            },
          });
        }
        items.push(view.pull.userData.tabHit);
        for (const fh of view.pull.userData.frameHits) items.push(fh);
      } else if (!state.unlatched) {
        items.push(view.binder.parts.cordHit);
      }
    } else if (state.mode === 'film' && state.film) {
      movable.set(state.film.canister.userData.hit, filmGroup);
      items.push(state.film.canister.userData.hit, state.film.stripGroup.userData.hit);
    } else if (state.mode === 'detail' && state.detail) {
      movable.set(state.detail.group.userData.card, state.detail.group);
      items.push(state.detail.group.userData.card);
    }
    state.interactives = items;
  }

  function raycast(objects) {
    if (!objects.length) return [];
    scene.updateMatrixWorld();
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(objects, false);
    return hits.filter((h) => {
      if (h.object.userData.action === 'pull-frame') {
        return state.collectionView.canister.worldToLocal(h.point.clone()).x > 0.42;
      }
      if (h.object.userData.action === 'film-strip') {
        const slotX = state.film?.slotX ?? 0;
        return h.point.x > filmGroup.position.x + slotX + 0.02;
      }
      return true;
    });
  }

  function updatePointer(e) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function planePoint(ndc, y = 0.1) {
    raycaster.setFromCamera(ndc, camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const out = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, out);
    return out;
  }

  function setHoverFromHit(hit) {
    const obj = hit?.object || null;
    state.hovered = hit || null;
    const action = obj?.userData?.action;
    let cursor = 'default';
    if (movable.has(obj) || action === 'cord' || action === 'cover' || action === 'pull' || action === 'film-strip') cursor = 'grab';
    else if (action) cursor = 'pointer';
    canvas.style.cursor = cursor;
    for (const item of state.hoverItems) {
      item.hoverTarget = obj && item.hit === obj ? 1 : 0;
    }
  }

  function updateHover() {
    if (state.busy) {
      setHoverFromHit(null);
      return;
    }
    const hits = raycast(state.interactives);
    setHoverFromHit(hits[0] || null);
  }

  function onPointerDown(e) {
    if (state.drag || state.pendingClick || !e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    updatePointer(e);
    if (state.busy) return;

    const hits = raycast(state.interactives);
    const hit = hits[0];
    if (!hit) {
      if (state.mode === 'detail') onAction({ type: 'close-detail' });
      return;
    }
    const action = hit.object.userData.action;

    if (action === 'cord' || action === 'cover' || action === 'pull' || action === 'film-strip') {
      const view = state.collectionView;
      const axis = action === 'pull' ? view.canister : action === 'film-strip' ? filmGroup : view.binder.group;
      const inverse = axis.matrixWorld.clone().invert();
      const startX = hit.point.clone().applyMatrix4(inverse).x;
      state.drag = {
        type: action === 'film-strip' ? 'film' : action,
        id: e.pointerId,
        inverse, startX, lastX: startX, time: e.timeStamp, velocity: 0,
        startPull: state.pullValue,
        startAngle: view?.binder.parts.hinge.rotation.z,
        startStretch: view?.binder.parts.stretch,
        startStripX: state.film?.stripGroup.position.x,
        moved: false,
        downHit: hit,
      };
      if (action === 'cord') view.binder.parts.recoil = null;
      if (action === 'pull' && state.pullTween) state.pullTween.dead = true;
      if (state.film?.stripTween) state.film.stripTween.dead = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      canvas.style.cursor = 'grabbing';
      return;
    }

    const root = action === 'edit-cover' ? state.collectionView.binder.group : movable.get(hit.object);
    state.pendingClick = {
      action, hit, id: e.pointerId, root, start: root?.position.clone(),
      x: e.clientX, y: e.clientY, threshold: e.pointerType === 'touch' ? 8 : 5,
    };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
  }

  function moveObject(pc, e) {
    if (!pc.moved && Math.hypot(e.clientX - pc.x, e.clientY - pc.y) < pc.threshold) return;
    pc.moved = true;
    const { root, start, hit } = pc;
    if (!root) return;
    canvas.style.cursor = 'grabbing';
    const parent = root.parent;
    const point = planePoint(pointerNdc, hit.point.y);
    const delta = parent.worldToLocal(point).sub(parent.worldToLocal(hit.point.clone()));
    const handle = pc.action === 'edit-cover' ? state.collectionView.binder.parts.binderHit : hit.object;
    const anchor = handle.getWorldPosition(new THREE.Vector3());
    const offset = parent.worldToLocal(anchor.clone()).sub(root.position);
    const bounds = new THREE.Box3();
    for (const x of [-0.88, 0.88]) {
      for (const y of [-0.72, 0.72]) bounds.expandByPoint(parent.worldToLocal(planePoint({ x, y }, anchor.y)));
    }
    const previous = root.position.clone();
    root.position.x = clamp(start.x + delta.x, bounds.min.x - offset.x, bounds.max.x - offset.x);
    root.position.z = clamp(start.z + delta.z, bounds.min.z - offset.z, bounds.max.z - offset.z);
    if (root === filmGroup) {
      state.film.stripGroup.userData.clipPlane.constant = -FILM_CANISTER_X - root.position.x;
    } else if (state.mode === 'collection' && root === state.collectionView.binder.group && state.collectionOpened) {
      const shift = root.position.clone().sub(previous);
      for (const card of state.collectionView.cards) {
        if (Math.abs(card.position.x - previous.x) < 1.28 && Math.abs(card.position.z - previous.z) < 1.7) card.position.add(shift);
      }
    } else if (state.mode !== 'detail') {
      if (pc.action === 'binder' || pc.action === 'edit-cover') {
        const binder = state.mode === 'shelf' ? hit.object.parent : root;
        if (!reducedMotion.matches) shakeCards(binder, root.position.clone().sub(previous));
      }
      root.position.y = placementHeight(handle, root) + 0.16;
    }
    needsRender = true;
  }

  const sliding = new Set();

  function shakeCards(binder, shift) {
    const angle = binder.rotation.y + binder.parent.rotation.y;
    shift.applyAxisAngle(new THREE.Vector3(0, 1, 0), -angle).divideScalar(binder.scale.x).clampLength(0, 0.9);
    for (const [i, card] of binder.userData.parts.cards.entries()) {
      const p = card.userData.packed;
      const slip = 0.34 + (i % 4) * 0.1;
      p.vx -= shift.x * slip * 12;
      p.vz -= shift.z * slip * 12;
      p.spin += (shift.x * p.z - shift.z * p.x) * 5;
      sliding.add(card);
    }
  }

  function updateSlides(dt) {
    for (const card of sliding) {
      const p = card.userData.packed;
      const pos = card.position;
      for (let left = dt; left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        const friction = Math.exp(-8 * h);
        p.vx = (p.vx + (p.x - pos.x) * 54 * h) * friction;
        p.vz = (p.vz + (p.z - pos.z) * 54 * h) * friction;
        p.spin = (p.spin + (p.angle - card.rotation.y) * 38 * h) * friction;
        card.rotation.y = clamp(card.rotation.y + p.spin * h, -0.42, 0.42);
        const c = Math.cos(card.rotation.y), s = Math.abs(Math.sin(card.rotation.y));
        const w = (0.76 * c + 1.08 * s) * p.scale;
        const d = (1.08 * c + 0.76 * s) * p.scale;
        const x = pos.x + p.vx * h, z = pos.z + p.vz * h;
        pos.x = clamp(x, -1.14 + w, 1.14 - w);
        pos.z = clamp(z, -1.54 + d, 0.86 - d);
        if (pos.x !== x) p.vx *= -0.36;
        if (pos.z !== z) p.vz *= -0.36;
      }
      if (Math.hypot(p.vx, p.vz, p.spin, pos.x - p.x, pos.z - p.z, card.rotation.y - p.angle) < 0.006) {
        sliding.delete(card);
      }
      needsRender = true;
    }
  }

  function placementHeight(hit, root, supports = movable) {
    hit.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(hit);
    let height = hit.userData.action === 'chapter' ? 0.04 : 0;
    for (const [other, base] of supports) {
      if (base === root) continue;
      other.updateWorldMatrix(true, false);
      const b = new THREE.Box3().setFromObject(other);
      if (box.max.x < b.min.x || box.min.x > b.max.x || box.max.z < b.min.z || box.min.z > b.max.z) continue;
      const onLid = state.mode === 'collection' && box.max.x < base.position.x - OPEN_X;
      const thickness = { binder: onLid ? 0.16 : 0.33, chapter: 0.09, canister: 0.86 }[other.userData.action];
      height = Math.max(height, base.position.y + thickness * base.scale.x + 0.04);
    }
    return height;
  }

  function finishMove({ root }) {
    if (!root || root === filmGroup || state.mode === 'detail') return;
    const stack = [...movable].sort(([, a], [, b]) => a.position.y - b.position.y);
    const supports = [];
    for (const [hit, item] of stack) {
      item.position.y = placementHeight(hit, item, supports);
      supports.push([hit, item]);
    }
    needsRender = true;
  }

  function onDragMove(e) {
    needsRender = true;
    const d = state.drag;
    const x = planePoint(pointerNdc, d.downHit.point.y).applyMatrix4(d.inverse).x;
    const dx = x - d.startX;
    const dt = Math.max(0.008, (e.timeStamp - d.time) / 1000);
    const speed = clamp((x - d.lastX) / dt, -22, 22);
    d.velocity = lerp(d.velocity, speed, 1 - Math.exp(-dt / 0.035));
    d.lastX = x;
    d.time = e.timeStamp;
    if (Math.abs(dx) > (d.type === 'film' ? 0.08 : 0.04)) d.moved = true;
    if (!d.moved) return;
    if (d.type === 'cord') {
      state.collectionView.binder.parts.setCord(0, 0.55 * Math.tanh((d.startStretch + dx) / 0.55));
    } else if (d.type === 'cover') {
      const reach = Math.max(1.35, Math.abs(d.startX + OPEN_X));
      const cosine = Math.cos(d.startAngle) + dx / reach;
      state.collectionView.binder.parts.setTurn(Math.acos(clamp(cosine, -1, Math.cos(AJAR))));
    } else if (d.type === 'pull') {
      setPullImmediate(d.startPull + dx);
    } else if (d.type === 'film') {
      const film = state.film;
      const n = film.chapter.photos.length;
      const minX = film.targetX - film.meta.frameCenterX(n - 1);
      const maxX = film.targetX - film.meta.frameCenterX(0);
      film.stripGroup.position.x = clamp(d.startStripX + dx, minX, maxX);
      const idx = nearestFilmIndex(film.stripGroup.position.x);
      if (idx !== film.frameIndex) {
        film.frameIndex = idx;
        onAction({ type: 'frame-change', index: idx });
      }
    }
  }

  function onPointerMove(e) {
    if (!e.isPrimary) return;
    updatePointer(e);
    if (state.drag && e.pointerId === state.drag.id) {
      onDragMove(e);
      return;
    }
    if (state.pendingClick?.id === e.pointerId) {
      moveObject(state.pendingClick, e);
      return;
    }
    updateHover();
  }

  function releaseCapture(e) {
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {}
  }

  function recoilCord(velocity = 0) {
    const parts = state.collectionView.binder.parts;
    const from = parts.stretch;
    const recoil = {};
    parts.recoil = recoil;
    tweens.add({
      duration: 0.48,
      onUpdate: (_, k) => {
        if (parts.recoil === recoil) parts.setCord(0, settle(from, 0, velocity, 0.48, k));
      },
    });
  }

  function settleCover() {
    const { parts } = state.collectionView.binder;
    const from = parts.hinge.rotation.z;
    const target = state.collectionOpened ? Math.PI : AJAR;
    state.busy = true;
    tweens.add({
      duration: 0.38,
      onUpdate: (t) => parts.setTurn(lerp(from, target, t)),
      onComplete: () => { state.busy = false; },
    });
  }

  function onPointerUp(e) {
    if (!e.isPrimary) return;
    const d = state.drag;
    if (d && e.pointerId === d.id) {
      const velocity = d.velocity * Math.exp(-(e.timeStamp - d.time) / 65);
      state.drag = null;
      releaseCapture(e);
      canvas.style.cursor = 'default';
      if (d.type === 'cord') {
        const { stretch } = state.collectionView.binder.parts;
        if (!d.moved || Math.abs(stretch) > 0.2 || Math.abs(stretch + velocity * 0.045) > 0.25) {
          unlatchBinder();
        } else recoilCord(velocity);
      } else if (d.type === 'cover') {
        const angle = state.collectionView.binder.parts.hinge.rotation.z - clamp(velocity * 0.06, -0.5, 0.5);
        if (!d.moved || (state.collectionOpened ? angle < 1.85 : angle > 1.3)) {
          onAction({ type: state.collectionOpened ? 'close-binder' : 'open-binder' });
        } else settleCover();
      } else if (d.type === 'pull') {
        const p = state.pullValue;
        if (!d.moved) animatePullTo(p < 0.05 ? 2.1 : 0);
        else animatePullTo(p, velocity);
      } else if (d.type === 'film') {
        const film = state.film;
        if (!film) return;
        if (!d.moved) {
          const local = film.stripGroup.worldToLocal(d.downHit.point.clone());
          const { index, inFrame } = MD.filmFrameFromLocalX(film.meta, local.x);
          if (inFrame && index >= 0 && index < film.chapter.photos.length) {
            goToFrame(film.frameIndex);
            onAction({
              type: 'open-detail',
              chapterIndex: film.chapterIndex,
              photoIndex: index,
            });
            return;
          }
        }
        const projected = film.stripGroup.position.x + velocity * 0.14;
        goToFrame(nearestFilmIndex(projected), { velocity });
      }
      return;
    }

    const pc = state.pendingClick;
    state.pendingClick = null;
    if (pc && e.pointerId === pc.id) {
      releaseCapture(e);
      if (state.busy) return;
      updatePointer(e);
      moveObject(pc, e);
      if (pc.moved) {
        finishMove(pc);
        setHoverFromHit(null);
        return;
      }
      const a = pc.action;
      if (a === 'binder') {
        if (state.mode === 'shelf') {
          const item = state.shelfItems.find((it) => it.hit === pc.hit.object);
          if (item?.collectionId) onAction({ type: 'open-collection', id: item.collectionId });
        } else if (!state.collectionOpened && !state.unlatched) {
          unlatchBinder();
        }
      } else if (a === 'edit-cover') {
        onAction({ type: 'edit-cover' });
      } else if (a === 'chapter') {
        onAction({
          type: 'open-chapter',
          chapterIndex: pc.hit.object.userData.chapterIndex,
          photoIndex: 0,
        });
      } else if (a === 'pull-frame') {
        onAction({
          type: 'open-chapter',
          chapterIndex: pc.hit.object.userData.chapterIndex,
          photoIndex: pc.hit.object.userData.photoIndex,
        });
      } else if (a === 'new-collection') {
        onAction({ type: 'new-collection' });
      }
    }
  }

  function onPointerCancel(e) {
    if (!e.isPrimary) return;
    if (state.drag && e.pointerId === state.drag.id) {
      const d = state.drag;
      state.drag = null;
      releaseCapture(e);
      if (d.type === 'cord') {
        recoilCord();
      } else if (d.type === 'cover') {
        settleCover();
      } else if (d.type === 'pull') {
        animatePullTo(state.pullValue);
      } else if (d.type === 'film') {
        goToFrame(nearestFilmIndex(state.film.stripGroup.position.x));
      }
    }
    if (state.pendingClick?.moved) finishMove(state.pendingClick);
    state.pendingClick = null;
    canvas.style.cursor = 'default';
  }

  let wheelLock = 0;
  function onWheel(e) {
    if (state.mode !== 'film' || !state.film || state.busy) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelLock < 180) return;
    if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
    wheelLock = now;
    const dir = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    stepFrame(dir > 0 ? 1 : -1);
  }

  function onPointerLeave() {
    if (!state.drag) {
      pointerNdc.set(0, 0);
      setHoverFromHit(null);
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('resize', resize);

  function animate() {
    requestAnimationFrame(animate);
    const now = performance.now();
    const dt = Math.min(0.075, (now - lastTime) / 1000);
    lastTime = now;
    updateSlides(dt);
    if (tweens.list.length) needsRender = true;
    tweens.update(reducedMotion.matches ? Infinity : dt);

    // hover easing
    for (const item of state.hoverItems) {
      const next = reducedMotion.matches ? 0 : item.hover + (item.hoverTarget - item.hover) * Math.min(1, dt * 11);
      if (Math.abs(next - item.hover) > 0.0002) {
        needsRender = true;
        item.hover = next;
        item.apply(item.hover);
      }
    }

    // gentle parallax from pointer
    const dx = (reducedMotion.matches ? 0 : pointerNdc.x * 0.025) - state.parallax.x;
    const dy = (reducedMotion.matches ? 0 : pointerNdc.y * 0.015) - state.parallax.y;
    if (!needsRender && Math.abs(dx) + Math.abs(dy) < 0.0002) return;
    needsRender = false;
    state.parallax.x += dx * Math.min(1, dt * 3.2);
    state.parallax.y += dy * Math.min(1, dt * 3.2);
    if (reducedMotion.matches) state.parallax.set(0, 0);

    camera.position.copy(state.camState.pos);
    camera.position.x += state.parallax.x;
    camera.position.y += state.parallax.y;
    camTargetScratch.copy(state.camState.target);
    camera.lookAt(camTargetScratch);
    if (Math.abs(camera.fov - state.camState.fov) > 0.01) {
      camera.fov = state.camState.fov;
      camera.updateProjectionMatrix();
    }

    renderer.render(scene, camera);
  }

  resize();
  animate();

  return {
    showShelf,
    showCollection,
    get unlatched() { return state.unlatched; },
    openBinder,
    closeBinder,
    showFilm,
    closeFilm,
    goToFrame,
    stepFrame,
    showDetail,
    updateDetail,
    hideDetail,
    removeCollection(id) {
      const view = state.collectionCache.get(id);
      if (view) {
        if (state.collectionView === view) {
          if (state.mode === 'collection') hideAllGroups();
          state.collectionView = null;
        }
        disposeGroup(view.root);
        state.collectionCache.delete(id);
      }
      state.shelfKey = null;
    },
  };
}
