import './styles.css';
import { BUILTIN_COLLECTIONS } from './data.js';
import { icon } from './icons.js';
import {
  loadCustomCollections,
  saveCustomCollection,
  deleteCustomCollection,
} from './db.js';
import { createStage3D } from './three/stage3d.js';
import { photoSrc } from './three/textures.js';

const hudEl = document.getElementById('hud');
const layerEl = document.getElementById('layer');
const faderEl = document.getElementById('fader');
const canvasEl = document.getElementById('scene');

const state = {
  view: 'shelf',
  collections: [],
  collectionId: null,
  opened: false,
  chapterIndex: null,
  frameIndex: 0,
  detail: null,
  modal: null,
  filmLeaving: false,
};

let stage = null;
let credits = {};
let modalPreviewUrls = [];
let toastTimer = null;
let deleteTimer = null;
let fadeToken = 0;

/* ---------- helpers ---------- */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function totalPhotos(collection) {
  return (collection?.chapters || []).reduce((n, ch) => n + ch.photos.length, 0);
}

function getCollection() {
  return state.collections.find((c) => c.id === state.collectionId) || null;
}

function creditFor(photo) {
  if (!photo?.src) return null;
  const key = photo.src.replace(/^\/?photos\//, '');
  return credits[key] || null;
}

function defaultDate() {
  const now = new Date();
  return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toast(message) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2200);
}

async function loadFonts() {
  const specs = [
    ['400 40px "LXGW WenKai"', '行旅手帐京都红叶季古寺枫庭竹林岚山'],
    ['600 40px "LXGW WenKai"', '行旅手帐京都红叶季古寺枫庭竹林岚山'],
    ['700 40px "Playfair Display"', 'Photo Journal'],
    ['600 40px "Playfair Display"', 'Photo Journal'],
    ['400 40px "Bebas Neue"', 'KYOTO 35mm PULL'],
    ['600 40px "Caveat"', 'travel 16'],
    ['700 40px "Caveat"', 'Kyoto'],
    ['700 20px "Courier Prime"', 'photos'],
    ['400 20px "Courier Prime"', 'a book of light 01 / 05'],
  ];
  try {
    await Promise.all(specs.map(([font, text]) => document.fonts.load(font, text)));
  } catch {
    /* fall back to system fonts */
  }
  try {
    await document.fonts.ready;
  } catch {
    /* ignore */
  }
}

/* ---------- HUD ---------- */

function shelfHud() {
  const cols = state.collections;
  const total = cols.reduce((n, c) => n + totalPhotos(c), 0);
  return `
  <div class="hud-shelf">
    <button class="btn-ghost shelf-settings" aria-label="设置" data-action="settings">${icon('settings')}<span>设置</span></button>
    <header class="shelf-head">
      <div class="brand">
        <span class="brand-mark">${icon('aperture')}</span>
        <div class="brand-text">
          <p class="brand-eyebrow">TRAVEL PHOTO JOURNAL</p>
          <h1 class="brand-title">行旅手帐</h1>
        </div>
      </div>
      <p class="shelf-sub">把每一次出发，收进一本可以翻的手帐。</p>
    </header>
    <footer class="shelf-foot">
      <span>${cols.length} 个收藏夹 · ${total} 张照片</span>
      <span>示例照片来自 Wikimedia Commons</span>
    </footer>
    <p class="hint hint--shelf">拖动摆放手帐 · 轻点查看</p>
  </div>`;
}

function collectionHud() {
  const c = getCollection();
  if (!c) return '';
  const open = state.opened;
  const hint = open ? '轻点信息卡编辑 · 拖动照片摆放 · 拉 PULL 抽出胶片'
    : stage.unlatched ? '按住封面向左翻开，或轻点封面' : '拉红绳或轻点封面解扣 · 轻点信息卡编辑';
  const total = totalPhotos(c);
  return `
  <div class="hud-collection">
    <header class="topbar">
      <button class="btn-ghost" data-action="go-shelf">${icon('arrow-left')}<span>收藏夹</span></button>
      <nav class="coll-tabs" aria-label="收藏夹">
        ${state.collections
          .map(
            (x) => `
          <button class="coll-tab ${x.id === c.id ? 'is-active' : ''}" data-action="switch-collection" data-id="${esc(x.id)}">${esc(x.shortTitle || x.title)}</button>`
          )
          .join('')}
      </nav>
      <div class="topbar-right">
        <button class="btn-ghost" aria-label="设置" data-action="settings">${icon('settings')}<span>设置</span></button>
        ${c.custom ? `<button class="btn-ghost btn-del" data-action="delete-collection" data-id="${esc(c.id)}">${icon('trash')}<span>删除</span></button>` : ''}
        ${open || stage.unlatched ? `<button class="btn-ghost btn-ghost--end" data-action="close-binder"><span>收起手帐</span>${icon('collapse')}</button>` : ''}
      </div>
    </header>
    <div class="stage-intro">
      <p class="stage-quote">“${esc(c.tagline || '')}”</p>
      <p class="stage-meta">${esc(c.location)} · ${esc(c.date)} · ${total} 张</p>
    </div>
    <p class="hint">${hint}</p>
  </div>`;
}

function filmHud() {
  const c = getCollection();
  const chapter = c?.chapters?.[state.chapterIndex];
  if (!c || !chapter) return '';
  const total = chapter.photos.length;
  return `
  <div class="hud-film">
    <header class="film-top">
      <button class="btn-ghost" data-action="close-film">${icon('arrow-left')}<span>收进手帐</span></button>
      <div class="film-heading">
        <p class="film-eyebrow">${esc(c.title)} · 第 ${pad2(state.chapterIndex + 1)} / ${pad2(c.chapters.length)} 卷</p>
        <h2><span class="film-count" data-film-count>${pad2(state.frameIndex + 1)}</span> / ${pad2(total)} <span class="film-chap">${esc(chapter.title)}</span></h2>
      </div>
      <span class="topbar-spacer"></span>
    </header>
    <footer class="film-controls">
      <button class="film-btn" data-action="film-prev" aria-label="上一张">${icon('chev-left')}</button>
      <button class="film-btn film-btn--expand" data-action="film-expand" aria-label="放大当前照片">${icon('expand')}</button>
      <button class="film-btn" data-action="film-next" aria-label="下一张">${icon('chev-right')}</button>
    </footer>
    <p class="hint">拖动卷筒摆放 · 滑动胶片浏览 · 轻点画面放大</p>
  </div>`;
}

function detailHud() {
  return `
  <div class="hud-detail">
    <button class="detail-close" data-action="close-detail" aria-label="关闭">${icon('close')}</button>
    <button class="detail-nav detail-nav--prev" data-action="detail-prev" aria-label="上一张">${icon('chev-left')}</button>
    <button class="detail-nav detail-nav--next" data-action="detail-next" aria-label="下一张">${icon('chev-right')}</button>
    <p class="detail-hint">拖动照片摆放 · ← → 切换 · 点击空白处返回</p>
  </div>`;
}

function updateFilmHud() {
  const c = getCollection();
  const chapter = c?.chapters?.[state.chapterIndex];
  if (!chapter) return;
  const countEl = hudEl.querySelector('[data-film-count]');
  if (countEl) countEl.textContent = pad2(state.frameIndex + 1);
  const prev = hudEl.querySelector('[data-action="film-prev"]');
  const next = hudEl.querySelector('[data-action="film-next"]');
  if (prev) prev.disabled = state.frameIndex <= 0;
  if (next) next.disabled = state.frameIndex >= chapter.photos.length - 1;
}

function renderHud() {
  if (state.detail) {
    hudEl.innerHTML = detailHud();
    return;
  }
  if (state.view === 'shelf') hudEl.innerHTML = shelfHud();
  else if (state.view === 'collection') hudEl.innerHTML = collectionHud();
  else if (state.view === 'film') {
    hudEl.innerHTML = filmHud();
    updateFilmHud();
  }
}

/* ---------- view transitions ---------- */

function withFade(fn) {
  const token = ++fadeToken;
  faderEl.classList.add('is-on');
  setTimeout(async () => {
    if (token !== fadeToken) return;
    try {
      await fn();
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(() => {
      if (token === fadeToken) faderEl.classList.remove('is-on');
    });
  }, 200);
}

function openCollection(id) {
  const c = state.collections.find((x) => x.id === id);
  if (!c || state.view !== 'shelf') return;
  withFade(async () => {
    state.view = 'collection';
    state.collectionId = id;
    state.opened = false;
    state.chapterIndex = null;
    state.frameIndex = 0;
    state.detail = null;
    await stage.showCollection(c, { opened: false });
    renderHud();
  });
}

function backToShelf() {
  if (state.view === 'shelf') return;
  withFade(async () => {
    state.view = 'shelf';
    state.collectionId = null;
    state.opened = false;
    state.chapterIndex = null;
    state.frameIndex = 0;
    state.detail = null;
    await stage.showShelf(state.collections);
    renderHud();
  });
}

function switchCollection(id) {
  if (id === state.collectionId) return;
  const c = state.collections.find((x) => x.id === id);
  if (!c) return;
  withFade(async () => {
    state.collectionId = id;
    state.opened = false;
    state.chapterIndex = null;
    state.frameIndex = 0;
    state.detail = null;
    await stage.showCollection(c, { opened: false });
    renderHud();
  });
}

function openBinder() {
  if (state.view !== 'collection' || state.opened) return;
  state.opened = true;
  stage.openBinder();
  renderHud();
}

function closeBinder() {
  if (state.view !== 'collection' || (!state.opened && !stage.unlatched)) return;
  stage.closeBinder(() => {
    state.opened = false;
    renderHud();
  });
}

function openChapter(chapterIndex, photoIndex = 0) {
  const c = getCollection();
  const chapter = c?.chapters?.[chapterIndex];
  if (!chapter) return;
  withFade(async () => {
    state.view = 'film';
    state.chapterIndex = chapterIndex;
    state.frameIndex = Math.max(0, Math.min(chapter.photos.length - 1, photoIndex));
    state.detail = null;
    await stage.showFilm(c, chapterIndex, state.frameIndex);
    renderHud();
  });
}

function closeFilm() {
  if (state.view !== 'film' || state.detail || state.filmLeaving) return;
  state.filmLeaving = true;
  stage.closeFilm(async () => {
    state.filmLeaving = false;
    state.view = 'collection';
    state.opened = true;
    state.chapterIndex = null;
    state.frameIndex = 0;
    await stage.showCollection(getCollection(), { opened: true });
    renderHud();
  });
}

function goFrame(index) {
  const c = getCollection();
  const chapter = c?.chapters?.[state.chapterIndex];
  if (!chapter) return;
  const target = Math.max(0, Math.min(chapter.photos.length - 1, index));
  stage.goToFrame(target);
}

function openDetail(chapterIndex, photoIndex) {
  const c = getCollection();
  const chapter = c?.chapters?.[chapterIndex];
  if (!chapter) return;
  state.detail = {
    chapterIndex,
    photoIndex: Math.max(0, Math.min(chapter.photos.length - 1, photoIndex)),
  };
  stage.showDetail(c, chapterIndex, state.detail.photoIndex);
  renderHud();
}

function closeDetail() {
  if (!state.detail) return;
  state.detail = null;
  stage.hideDetail();
  renderHud();
}

function stepDetail(delta) {
  if (!state.detail) return;
  const c = getCollection();
  const chapter = c?.chapters?.[state.detail.chapterIndex];
  if (!chapter) return;
  const n = chapter.photos.length;
  state.detail.photoIndex = (state.detail.photoIndex + delta + n) % n;
  stage.updateDetail(c, state.detail.chapterIndex, state.detail.photoIndex);
  renderHud();
}

function handleStageAction(evt) {
  if (!evt) return;
  if (evt.type === 'open-collection') openCollection(evt.id);
  else if (evt.type === 'new-collection') openModal();
  else if (evt.type === 'unlatched') renderHud();
  else if (evt.type === 'edit-cover') {
    openSettings();
    layerEl.querySelector('[name="location"]').focus();
  }
  else if (evt.type === 'open-binder') openBinder();
  else if (evt.type === 'close-binder') closeBinder();
  else if (evt.type === 'open-chapter') openChapter(evt.chapterIndex, evt.photoIndex ?? 0);
  else if (evt.type === 'open-detail') openDetail(evt.chapterIndex, evt.photoIndex);
  else if (evt.type === 'close-detail') closeDetail();
  else if (evt.type === 'frame-change') {
    state.frameIndex = evt.index;
    updateFilmHud();
  }
}

function handleDelete(btn) {
  const id = btn.dataset.id;
  if (btn.dataset.confirm !== '1') {
    btn.dataset.confirm = '1';
    btn.classList.add('is-confirm');
    btn.innerHTML = '再点一次删除';
    clearTimeout(deleteTimer);
    deleteTimer = setTimeout(() => {
      if (btn.isConnected) {
        btn.dataset.confirm = '';
        btn.classList.remove('is-confirm');
        btn.innerHTML = `${icon('trash')}<span>删除</span>`;
      }
    }, 2600);
    return;
  }
  clearTimeout(deleteTimer);
  const index = state.collections.findIndex((c) => c.id === id);
  if (index >= 0) {
    const [removed] = state.collections.splice(index, 1);
    removed.chapters.forEach((ch) =>
      ch.photos.forEach((p) => {
        if (p.url) URL.revokeObjectURL(p.url);
      })
    );
  }
  stage.removeCollection(id);
  deleteCustomCollection(id);
  toast('已删除收藏夹');
  withFade(async () => {
    state.view = 'shelf';
    state.collectionId = null;
    state.opened = false;
    state.chapterIndex = null;
    state.detail = null;
    await stage.showShelf(state.collections);
    renderHud();
  });
}

/* ---------- collection settings ---------- */

function openSettings() {
  if (getCollection()) return openModal(getCollection());
  state.modal = 'settings';
  hudEl.inert = true;
  layerEl.innerHTML = `
    <div class="modal" data-action="modal-backdrop">
      <section class="modal__card" role="dialog" aria-modal="true" aria-label="手帐设置">
        <div class="modal__head">
          <div><p class="modal__eyebrow">JOURNAL SETTINGS</p><h2>手帐设置</h2></div>
          <button class="modal__close" data-action="close-modal" aria-label="关闭">${icon('close')}</button>
        </div>
        <div class="journal-list">${state.collections.map(c => `
          <button data-action="edit" data-id="${esc(c.id)}">
            <img src="${esc(photoSrc(c.chapters[0].photos[0]))}" alt="">
            <span>${esc(c.title)}<small>${esc(c.date)} · ${c.chapters.length} 卷 · ${totalPhotos(c)} 张</small></span>
            ${icon('chev-right')}
          </button>`).join('')}</div>
        <button class="file-drop add-journal" data-action="new">${icon('plus')} 新建收藏夹</button>
        <p class="storage-note">照片和修改仅保存在当前浏览器。</p>
      </section>
    </div>`;
  layerEl.querySelector('.modal__close').focus();
}

function openModal(collection) {
  state.modal = collection ? 'edit' : 'new';
  hudEl.inert = true;
  renderModal(collection);
}

function closeModal() {
  if (layerEl.querySelector('[aria-busy="true"]')) return;
  state.modal = null;
  hudEl.inert = false;
  modalPreviewUrls.forEach((u) => URL.revokeObjectURL(u));
  modalPreviewUrls = [];
  layerEl.innerHTML = '';
  hudEl.querySelector('[data-action="settings"]')?.focus({preventScroll:true});
}

function renderModal(collection) {
  const heading = collection ? '编辑收藏夹' : '新建收藏夹';
  layerEl.innerHTML = `
  <div class="modal" data-action="modal-backdrop">
    <form class="modal__card editor" role="dialog" aria-modal="true" aria-label="${heading}" novalidate>
      <div class="modal__head">
        <div>
          <p class="modal__eyebrow">${collection ? 'EDIT COLLECTION' : 'NEW COLLECTION'}</p>
          <h2>${heading}</h2>
        </div>
        <button type="button" class="modal__close" data-action="close-modal" aria-label="关闭">${icon('close')}</button>
      </div>
      <div class="editor-body"><div class="cover-fields">
      <label class="field">
        <span>主题名</span>
        <input name="title" maxlength="18" placeholder="例如：川西 · 雪山" autocomplete="off" required>
      </label>
      <div class="field-row">
        <label class="field"><span>封面标签</span><input name="label" maxlength="12" placeholder="默认用主题名"></label>
        <label class="field"><span>胶卷字样</span><input name="filmCode" maxlength="7" placeholder="MY ROLL"></label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>地点</span>
          <input name="location" maxlength="20" placeholder="例如：四川 · 川西" autocomplete="off">
        </label>
        <label class="field">
          <span>日期</span>
          <input name="date" maxlength="12" placeholder="例如：2025.10" value="${defaultDate()}" autocomplete="off">
        </label>
      </div>
      <label class="field"><span>旅行寄语</span><input name="tagline" maxlength="40" placeholder="写一句旅途中的记忆"></label>
      <div class="field">
        <span>胶带颜色</span>
        <div class="swatches">
          ${['yellow', 'blue', 'coral', 'green']
            .map(
              (a, i) => `
            <label class="swatch swatch--${a}">
              <input type="radio" name="accent" aria-label="${['黄色','蓝色','珊瑚色','绿色'][i]}" value="${a}" ${i === 0 ? 'checked' : ''}>
              <span></span>
            </label>`
            )
            .join('')}
        </div>
      </div>
      </div><div class="roll-fields">
      <div class="roll-head"><select aria-label="选择胶卷"></select><button class="btn-ghost" type="button" data-roll-add>${icon('plus')} 新增胶卷</button></div>
      <label class="field"><span>胶卷名称</span><input name="roll" maxlength="16"></label>
      <div class="file-preview" data-preview></div>
      <label class="field field--files">
        <input type="file" name="photos" accept="image/*" multiple>
        <span class="file-drop">${icon('plus')} 添加照片</span>
      </label>
      <div data-photo></div>
      </div></div>
      <p class="modal__error" role="alert" data-error></p>
      <div class="modal__actions">
        <small>仅保存到当前浏览器</small>
        <button type="button" class="btn-soft" data-action="close-modal">取消</button>
        <button type="submit" class="btn-primary">保存</button>
      </div>
    </form>
  </div>`;
  bindModal(collection);
}

function bindModal(original) {
  const form = layerEl.querySelector('form');
  const fields = form.elements;
  if (original) {
    for (const key of ['title', 'location', 'date', 'filmCode', 'tagline', 'accent']) {
      fields[key].value = original[key] || '';
    }
    fields.label.value = original.label ?? (original.custom ? original.shortTitle : original.latin);
  }
  const fileInput = form.querySelector('input[name="photos"]');
  const preview = form.querySelector('[data-preview]');
  const errorEl = form.querySelector('[data-error]');
  const rolls = form.querySelector('select');
  const detail = form.querySelector('[data-photo]');
  const chapters = structuredClone(original?.chapters || []);
  let current = chapters[0];

  function addRoll() {
    const n = chapters.length + 1;
    current = { id: crypto.randomUUID(), title: `第 ${n} 卷`, latin: `Roll ${pad2(n)}`, photos: [] };
    chapters.push(current);
  }

  function showRoll(index = 0) {
    errorEl.textContent = '';
    rolls.replaceChildren(...chapters.map((ch, i) => new Option(`${pad2(i + 1)} · ${ch.title}`, i, false, ch === current)));
    fields.roll.value = current.title;
    const photos = current.photos;
    preview.innerHTML = photos.map((p, i) => `
      <button type="button" class="file-preview__item" aria-pressed="${i === index}" data-index="${i}">
        <img src="${esc(photoSrc(p))}" alt="${esc(p.title || `照片 ${i + 1}`)}">
      </button>`).join('');
    const photo = photos[index];
    if (!photo) {
      detail.innerHTML = '<p class="storage-note">选择一张或多张照片，每 4 张自动分卷。保存时会略过空卷。</p>';
      return;
    }
    detail.innerHTML = `
      <div class="photo-head">照片 ${index + 1} / ${photos.length}<button type="button" class="btn-ghost btn-del">${icon('trash')} 移除</button></div>
      <label class="field"><span>照片标题</span><input data-key="title" maxlength="28" value="${esc(photo.title)}"></label>
      <div class="field-row">
        <label class="field"><span>拍摄地</span><input data-key="location" maxlength="24" value="${esc(photo.location)}" placeholder="同收藏夹"></label>
        <label class="field"><span>拍摄日期</span><input data-key="date" maxlength="12" value="${esc(photo.date)}" placeholder="同收藏夹"></label>
      </div>
      <label class="field"><span>照片备注</span><input data-key="note" maxlength="60" value="${esc(photo.note)}" placeholder="记录这一刻"></label>`;
    detail.oninput = e => { photo[e.target.dataset.key] = e.target.value; };
    detail.querySelector('button').onclick = () => {
      photos.splice(index, 1);
      showRoll(Math.max(0, Math.min(index, photos.length - 1)));
    };
  }
  if (!current) addRoll();
  showRoll();
  form.querySelector('.modal__close').focus();
  fields.roll.oninput = () => {
    current.title = fields.roll.value;
    rolls.selectedOptions[0].text = `${pad2(rolls.selectedIndex + 1)} · ${current.title}`;
  };
  rolls.onchange = () => {
    current = chapters[rolls.selectedIndex];
    showRoll();
  };
  preview.onclick = e => {
    const button = e.target.closest('button');
    if (button) showRoll(Number(button.dataset.index));
  };
  form.querySelector('[data-roll-add]').onclick = () => {
    const empty = chapters.find(ch => !ch.photos.length);
    if (empty) current = empty;
    else if (chapters.length < 15) addRoll();
    else {
      errorEl.textContent = '每本手帐最多 15 卷';
      return;
    }
    showRoll();
    fields.roll.select();
  };
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files].filter(file => file.type.startsWith('image/'));
    fileInput.value = '';
    const space = (15 - chapters.length) * 4 + Math.max(0, 4 - current.photos.length);
    if (!files.length || files.length > space) {
      errorEl.textContent = `请选择图片，当前最多还可添加 ${space} 张`;
      return;
    }
    for (const file of files) {
      if (current.photos.length >= 4) addRoll();
      const url = URL.createObjectURL(file);
      modalPreviewUrls.push(url);
      current.photos.push({ file, url, title: file.name.replace(/\.[^.]+$/, '').slice(0, 28) });
    }
    showRoll(current.photos.length - 1);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    const location = String(data.get('location') || '').trim() || '我的旅行';
    const date = String(data.get('date') || '').trim() || defaultDate();
    const accent = String(data.get('accent') || 'yellow');
    if (!title) {
      errorEl.textContent = '先给这个主题起个名字吧';
      form.querySelector('[name="title"]').focus();
      return;
    }
    const filled = chapters.filter(ch => ch.photos.length);
    if (!filled.length) {
      errorEl.textContent = '至少选一张照片，才能收进手帐';
      return;
    }
    const submitBtn = form.querySelector('.btn-primary');
    form.inert = true;
    form.setAttribute('aria-busy', 'true');
    submitBtn.textContent = '保存中…';
    const shortTitle = title.split(/[·•\-—/\s]/).filter(Boolean)[0]?.slice(0, 4) || title.slice(0, 4);
    const record = {
      id: `custom-${crypto.randomUUID()}`, createdAt: Date.now(), custom: true, latin: 'My Roll',
      ...original, title, shortTitle, location, date, accent,
      label: fields.label.value.trim() || shortTitle,
      filmCode: fields.filmCode.value.trim() || 'MY ROLL',
      tagline: fields.tagline.value.trim(), chapters: structuredClone(filled),
    };
    try {
      record.chapters.forEach((ch, i) => { ch.title = ch.title.trim() || `第 ${i + 1} 卷`; });
      await mapLimit(record.chapters.flatMap(ch => ch.photos), 4, async photo => {
        if (photo.file) photo.blob = await fileToJpegBlob(photo.file);
        delete photo.url;
        delete photo.file;
      });
      await saveCustomCollection(record);
    } catch (err) {
      errorEl.textContent = err.name === 'QuotaExceededError' ? '浏览器空间不足，请减少照片' : '保存失败，请检查图片格式和浏览器存储权限';
      return;
    } finally {
      form.inert = false;
      form.removeAttribute('aria-busy');
      submitBtn.textContent = '保存';
    }
    const saved = hydrateCustom(record);
    if (original) {
      stage.removeCollection(original.id);
      state.collections[state.collections.indexOf(original)] = saved;
      for (const ch of original.chapters) for (const p of ch.photos) if (p.url) URL.revokeObjectURL(p.url);
    } else state.collections.push(saved);
    closeModal();
    withFade(async () => {
      if (state.view === 'collection') await stage.showCollection(saved, { opened: state.opened });
      else await stage.showShelf(state.collections);
      renderHud();
    });
    toast('已保存到当前浏览器');
  });
}

/* ---------- custom collections ---------- */

function hydrateCustom(record) {
  return {
    ...record,
    custom: !BUILTIN_COLLECTIONS.some(c => c.id === record.id),
    chapters: (record.chapters || []).map((ch) => ({
      ...ch,
      photos: (ch.photos || []).map((p) => ({
        ...p,
        url: p.blob ? URL.createObjectURL(p.blob) : p.url,
      })),
    })),
  };
}

function loadImageEl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image load failed'));
    };
    img.src = url;
  });
}

function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    return createImageBitmap(file).catch(() => loadImageEl(file));
  }
  return loadImageEl(file);
}

async function fileToJpegBlob(file, maxSide = 1400, quality = 0.82) {
  const bitmap = await loadBitmap(file);
  const w0 = bitmap.width || bitmap.naturalWidth;
  const h0 = bitmap.height || bitmap.naturalHeight;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  if (bitmap.close) bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  return blob || file;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/* ---------- events ---------- */

hudEl.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'go-shelf') backToShelf();
  else if (action === 'settings') openSettings();
  else if (action === 'switch-collection') switchCollection(el.dataset.id);
  else if (action === 'close-binder') closeBinder();
  else if (action === 'close-film') closeFilm();
  else if (action === 'film-prev') goFrame(state.frameIndex - 1);
  else if (action === 'film-next') goFrame(state.frameIndex + 1);
  else if (action === 'film-expand') openDetail(state.chapterIndex, state.frameIndex);
  else if (action === 'close-detail') closeDetail();
  else if (action === 'detail-prev') stepDetail(-1);
  else if (action === 'detail-next') stepDetail(1);
  else if (action === 'delete-collection') handleDelete(el);
});

layerEl.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'close-modal') closeModal();
  else if (action === 'edit') openModal(state.collections.find(c => c.id === el.dataset.id));
  else if (action === 'new') openModal();
  else if (action === 'modal-backdrop' && e.target === el) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (state.modal) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  if (state.detail) {
    if (e.key === 'Escape') closeDetail();
    else if (e.key === 'ArrowLeft') stepDetail(-1);
    else if (e.key === 'ArrowRight') stepDetail(1);
    return;
  }
  if (state.view === 'film') {
    if (e.key === 'Escape') closeFilm();
    else if (e.key === 'ArrowLeft') goFrame(state.frameIndex - 1);
    else if (e.key === 'ArrowRight') goFrame(state.frameIndex + 1);
    else if (
      (e.key === 'Enter' || e.key === ' ') &&
      !(document.activeElement instanceof HTMLButtonElement)
    ) {
      e.preventDefault();
      openDetail(state.chapterIndex, state.frameIndex);
    }
  } else if (state.view === 'collection') {
    if (e.key === 'Escape') {
      if (state.opened || stage.unlatched) closeBinder();
      else backToShelf();
    }
  }
});

/* ---------- init ---------- */

async function init() {
  await loadFonts();
  try {
    const res = await fetch('photos/credits.json');
    if (res.ok) credits = await res.json();
  } catch {
    /* credits are optional */
  }
  const records = await loadCustomCollections();
  const collections = new Map(BUILTIN_COLLECTIONS.map(c => [c.id, c]));
  for (const record of records) collections.set(record.id, hydrateCustom(record));
  state.collections = [...collections.values()];
  stage = await createStage3D({
    canvas: canvasEl,
    onAction: handleStageAction,
    getCredit: creditFor,
  });
  await stage.showShelf(state.collections);
  renderHud();
  requestAnimationFrame(() => faderEl.classList.remove('is-on'));
}

init().catch((err) => {
  console.error(err);
  faderEl.classList.remove('is-on');
  hudEl.innerHTML = `<div class="fatal">3D 场景加载失败：${esc(err?.message || err)}</div>`;
});
