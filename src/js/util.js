'use strict';

const D = (window.D = { views: {}, ui: {}, actions: {}, changes: {}, inputs: {} });
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
D.$ = $;
D.$$ = $$;

D.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
D.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

D.fmtTime = (sec) => {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m >= 60) return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  return m + ':' + String(s).padStart(2, '0');
};
D.fmtHM = (sec) => {
  const m = Math.floor((Number(sec) || 0) / 60);
  return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
};
D.fmtDate = (ts) => {
  try { return new Date(ts).toLocaleString('en-US'); }
  catch (e) { return ''; }
};
D.debounce = (fn, ms) => {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
};
D.shuffleArray = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// ---------- Basit olay yolu ----------
const handlers = {};
D.on = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); };
D.emit = (ev, ...args) => {
  (handlers[ev] || []).forEach((f) => { try { f(...args); } catch (e) { console.error(ev, e); } });
};

// ---------- Bildirim ----------
D.toast = (msg, kind) => {
  const host = $('#toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3700);
};

// ---------- Pencere (modal) ----------
D.dialog = (opts) => new Promise((resolve) => {
  const root = $('#overlay-root');
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const buttons = opts.buttons || [{ id: 'ok', label: t('common.ok'), primary: true }];
  overlay.innerHTML =
    '<div class="modal ' + (opts.wide ? 'wide' : '') + '" role="dialog" aria-modal="true">' +
    '<div class="modal-head"><h3>' + D.esc(opts.title || '') + '</h3></div>' +
    '<div class="modal-body">' + (opts.html || '') + '</div>' +
    '<div class="modal-foot">' + buttons.map((b) =>
      '<button class="btn ' + (b.primary ? 'primary' : '') + ' ' + (b.danger ? 'danger' : '') + '" data-btn="' + b.id + '">' +
      D.esc(b.label) + '</button>').join('') + '</div></div>';
  root.appendChild(overlay);
  const modal = overlay.firstChild;
  const prevFocus = document.activeElement;

  const close = (id) => {
    let data = null;
    if (id !== 'cancel' && opts.collect) data = opts.collect(modal);
    overlay.remove();
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    resolve({ id, data });
  };
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close('cancel'); });
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close('cancel'); }
    else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && opts.enterSubmits !== false) {
      const primary = buttons.find((b) => b.primary);
      if (primary) { e.preventDefault(); close(primary.id); }
    }
  });
  modal.addEventListener('click', (e) => {
    const b = e.target.closest('[data-btn]');
    if (b) close(b.dataset.btn);
  });
  if (opts.onOpen) opts.onOpen(modal, close);
  renderIcons(modal);
  const first = modal.querySelector('input, textarea, select') || modal.querySelector('.btn.primary');
  if (first) first.focus();
});

D.confirm = async (msg, o) => {
  o = o || {};
  const r = await D.dialog({
    title: o.title || t('common.confirm'),
    html: '<p>' + D.esc(msg) + '</p>',
    buttons: [
      { id: 'cancel', label: t('common.cancel') },
      { id: 'ok', label: o.ok || t('common.ok'), primary: true, danger: !!o.danger }
    ]
  });
  return r.id === 'ok';
};

D.prompt = async (title, o) => {
  o = o || {};
  const r = await D.dialog({
    title,
    html: (o.label ? '<label class="field-label">' + D.esc(o.label) + '</label>' : '') +
      '<input class="input" type="text" id="prompt-input" maxlength="' + (o.max || 120) + '" value="' + D.esc(o.value || '') + '">',
    buttons: [{ id: 'cancel', label: t('common.cancel') }, { id: 'ok', label: o.ok || t('common.save'), primary: true }],
    collect: (m) => m.querySelector('#prompt-input').value.trim()
  });
  return r.id === 'ok' ? r.data : null;
};

// ---------- Context menu ----------
D.menu = (x, y, items) => {
  D.closeMenu();
  const m = document.createElement('div');
  m.className = 'ctx-menu';
  m.id = 'ctx-menu';
  items.forEach((it, i) => {
    if (it.sep) { m.insertAdjacentHTML('beforeend', '<div class="ctx-sep"></div>'); return; }
    m.insertAdjacentHTML('beforeend',
      '<button class="ctx-item ' + (it.danger ? 'danger' : '') + '" data-i="' + i + '">' +
      (it.icon ? icon(it.icon) : '<span class="ctx-gap"></span>') + '<span>' + D.esc(it.label) + '</span></button>');
  });
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
  m.addEventListener('click', (e) => {
    const b = e.target.closest('.ctx-item');
    if (!b) return;
    const it = items[Number(b.dataset.i)];
    D.closeMenu();
    if (it && it.onClick) it.onClick();
  });
};
D.closeMenu = () => { const m = $('#ctx-menu'); if (m) m.remove(); };
document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx-menu')) D.closeMenu(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') D.closeMenu(); });
window.addEventListener('blur', () => D.closeMenu());

// ---------- Cover artwork ----------
const artCache = new Map();
D.art = (name) => {
  if (!name) return Promise.resolve(null);
  if (artCache.has(name)) return artCache.get(name);
  const p = window.dokitify.artworkGet(name).catch(() => null);
  artCache.set(name, p);
  if (artCache.size > 300) artCache.delete(artCache.keys().next().value);
  return p;
};
D.coverHtml = (song, cls) =>
  '<div class="cover ' + (cls || '') + '" data-cover="' + D.esc((song && song.cover) || '') + '">' +
  ((song && song.cover) ? '' : icon('note')) + '</div>';
D.hydrate = (root) => {
  $$('[data-cover]:not([data-done])', root).forEach((el) => {
    el.dataset.done = '1';
    const name = el.dataset.cover;
    if (!name) return;
    D.art(name).then((url) => {
      if (!url) return;
      el.style.backgroundImage = 'url("' + url + '")';
      el.classList.add('has-art');
      el.textContent = '';
    });
  });
};

// ---------- Virtual list (for large libraries) ----------
D.VList = (host, o) => {
  host.innerHTML = '';
  const spacer = document.createElement('div');
  spacer.className = 'vl-spacer';
  const layer = document.createElement('div');
  layer.className = 'vl-layer';
  spacer.appendChild(layer);
  host.appendChild(spacer);
  let count = 0;
  let queued = false;
  const render = () => {
    queued = false;
    const top = host.scrollTop;
    const h = host.clientHeight || 400;
    const start = Math.max(0, Math.floor(top / o.rowH) - 6);
    const end = Math.min(count, Math.ceil((top + h) / o.rowH) + 6);
    let html = '';
    for (let i = start; i < end; i++) html += o.row(i);
    layer.innerHTML = html;
    layer.style.transform = 'translateY(' + start * o.rowH + 'px)';
    if (o.after) o.after(layer);
  };
  host.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(render); } });
  return {
    setCount(n) { count = n; spacer.style.height = n * o.rowH + 'px'; render(); },
    refresh: render,
    scrollTo(i) { host.scrollTop = Math.max(0, i * o.rowH - host.clientHeight / 2); }
  };
};
