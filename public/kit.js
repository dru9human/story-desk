/* 공용 도구: 선택자, 저장, 토스트, 모달, 확인창, 효과음, 난수 */
(function (root) {
  'use strict';
  const K = {};
  K.$ = (s, r) => (r || document).querySelector(s);
  K.$$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  K.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  K.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  K.pad = n => (n < 10 ? '0' : '') + n;
  K.lerp = (a, b, t) => a + (b - a) * t;
  K.rng = function (seed) {
    let a = seed >>> 0;
    const f = function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
    f.pick = arr => arr[Math.floor(f() * arr.length)];
    f.shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; };
    f.state = () => a; f.setState = s => { a = s >>> 0; };
    return f;
  };
  K.store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } }
  };
  K.loadJSON = function (k, def) {
    try { const v = JSON.parse(K.store.get(k) || 'null'); if (v == null) return def; if (def && typeof def === 'object' && !Array.isArray(def)) return Object.assign(def, v); return v; } catch (e) { return def; }
  };
  K.saveJSON = (k, v) => K.store.set(k, JSON.stringify(v));
  K.fmt = function (n) {
    n = Math.floor(n);
    if (!isFinite(n)) return '∞';
    if (Math.abs(n) < 1e9) return n.toLocaleString('ko-KR');
    const e = Math.floor(Math.log10(Math.abs(n)));
    return (n / Math.pow(10, e)).toFixed(2) + 'e' + e;
  };

  /* 토스트 */
  K.toast = function (msg, kind, ms) {
    let box = K.$('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = msg;
    box.appendChild(el);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms || 2200);
  };

  /* 모달 */
  let modalKeys = null, modalStack = [];
  K.modal = function (html, opts) {
    opts = opts || {};
    let ov = K.$('#modal');
    if (!ov) { ov = document.createElement('div'); ov.id = 'modal'; document.body.appendChild(ov); }
    if (ov.classList.contains('on') && opts.stack) modalStack.push({ html: ov.innerHTML, keys: modalKeys, cls: ov.className });
    ov.className = 'on ' + (opts.cls || '');
    ov.innerHTML = '<div class="mbox ' + (opts.box || '') + '">' + html + '</div>';
    modalKeys = opts.keys || null;
    if (opts.closeOnBg) ov.onclick = e => { if (e.target === ov) K.closeModal(); };
    else ov.onclick = null;
    return ov.firstChild;
  };
  K.closeModal = function () {
    const ov = K.$('#modal'); if (!ov) return;
    if (modalStack.length) { const s = modalStack.pop(); ov.className = s.cls; ov.innerHTML = s.html; modalKeys = s.keys; return; }
    ov.className = ''; ov.innerHTML = ''; modalKeys = null;
  };
  K.modalOpen = () => { const ov = K.$('#modal'); return !!(ov && ov.classList.contains('on')); };
  K.modalKey = function (e) { if (!K.modalOpen() || !modalKeys) return false; const f = modalKeys[e.code] || modalKeys[e.key]; if (f) { e.preventDefault(); f(e); return true; } return !!modalKeys._block; };
  K.confirm = function (msg, yes, no) {
    return new Promise(res => {
      const box = K.modal('<div class="mtext">' + msg + '</div><div class="mbtns"><button class="btn main" data-a="y">' + (yes || '확인') + ' <kbd>Enter</kbd></button><button class="btn" data-a="n">' + (no || '취소') + '</button></div>', { stack: true, box: 'small', keys: { Enter: () => done(true), NumpadEnter: () => done(true), KeyN: () => done(false), Backspace: () => done(false), _block: 1 } });
      function done(v) { K.closeModal(); res(v); }
      box.querySelector('[data-a=y]').onclick = () => done(true);
      box.querySelector('[data-a=n]').onclick = () => done(false);
    });
  };

  /* 효과음 (기본 꺼짐) */
  let ac = null;
  K.sound = false;
  function ctx() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } } return ac; }
  function tone(f, d, type, vol, slide, delay) {
    const c = ctx(); if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + d + 0.02);
  }
  function noise(d, vol, hp) {
    const c = ctx(); if (!c) return;
    const n = Math.floor(c.sampleRate * d), buf = c.createBuffer(1, n, c.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = hp || 800; s.buffer = buf; g.gain.value = vol || 0.1;
    s.connect(f); f.connect(g); g.connect(c.destination); s.start();
  }
  const SFX = {
    click: () => tone(660, 0.05, 'square', 0.04),
    card: () => tone(420, 0.08, 'triangle', 0.08, 1.6),
    hit: () => { noise(0.12, 0.12, 600); tone(160, 0.12, 'sawtooth', 0.06, 0.5); },
    big: () => { noise(0.3, 0.18, 300); tone(90, 0.35, 'sawtooth', 0.1, 0.4); },
    block: () => tone(300, 0.1, 'square', 0.06, 1.3),
    coin: () => { tone(988, 0.07, 'square', 0.05); tone(1319, 0.12, 'square', 0.05, 1, 0.06); },
    up: () => { tone(523, 0.08, 'triangle', 0.08); tone(659, 0.08, 'triangle', 0.08, 1, 0.07); tone(784, 0.14, 'triangle', 0.08, 1, 0.14); },
    win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.09, 1, i * 0.09)); },
    lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.06, 0.9, i * 0.14)); },
    zap: () => tone(1200, 0.12, 'sawtooth', 0.05, 0.3),
    chip: () => tone(880 + Math.random() * 200, 0.04, 'square', 0.035),
    mult: () => tone(330, 0.09, 'sawtooth', 0.06, 2),
    pick: () => tone(740, 0.06, 'sine', 0.08, 1.5)
  };
  K.sfx = function (name) { if (!K.sound) return; const f = SFX[name]; if (f) try { f(); } catch (e) { } };

  /* 화면 비율: 세로로 긴 창(500×1080 등)이면 body.portrait */
  K.watchLayout = function (cb) {
    function ap() {
      const w = window.innerWidth, h = window.innerHeight;
      const p = w < 760 || w / h < 0.75;
      document.body.classList.toggle('portrait', p);
      if (cb) cb(p, w, h);
    }
    window.addEventListener('resize', ap); ap();
  };

  root.K = K;
})(typeof window !== 'undefined' ? window : globalThis);
