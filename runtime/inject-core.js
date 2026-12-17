/* Aurora Shell injector — runs inside the Codex desktop renderer via CDP.
   Expects window.AuroraEngines (from engines.js) and window.__AURORA_THEME__ to be present.
   Safe to run at document-start (before <html> exists) and again after load. */
(function () {
  'use strict';

  if (window.__auroraShell) {
    try { window.__auroraShell.apply(window.__AURORA_THEME__ || {}); } catch (e) {}
    return;
  }

  function boot() {
    var rootEl = document.documentElement;
    if (!rootEl) return false;
    if (window.__auroraShell) return true;
    if (!window.AuroraEngines) return true; // engines missing, nothing to do

    var initial = window.__AURORA_THEME__ || {};
    var theme = {
      presetId: initial.presetId !== undefined ? initial.presetId : null,
      palette: (typeof initial.palette === 'number') ? initial.palette : 0,
      engine: initial.engine || 'shader',
      variant: initial.variant || 'aurora',
      colors: initial.colors || ['#2563eb', '#7c3aed', '#14b8a6'],
      accent: initial.accent || '#7cc4ff',
      speed: (typeof initial.speed === 'number') ? initial.speed : 1,
      blur: (typeof initial.blur === 'number') ? initial.blur : 10,
      dim: (typeof initial.dim === 'number') ? initial.dim : 0.22,
      glass: (typeof initial.glass === 'number') ? initial.glass : 0.38,
      autoDim: initial.autoDim !== false,
      dock: initial.dock !== false,
      media: { url: (initial.media && initial.media.url) || null, type: (initial.media && initial.media.type) || 'image' }
    };

    /* ---------- style ---------- */
    var STYLE = [
      'html, body { background: transparent !important; }',
      'html { color-scheme: dark !important; }',
      '#root { position: relative !important; z-index: 1; }',
      'main[class*="MainContentSurface"] { background: transparent !important; border-color: transparent !important; box-shadow: none !important; }',
      '[class*="MainContentTopFade"], [class*="TopFade"], [class*="BottomFade"] { background-image: none !important; background-color: transparent !important; }',
      'aside.app-shell-left-panel { background: rgb(8 12 22 / calc(var(--aurora-glass) + .04)) !important; backdrop-filter: blur(var(--aurora-blur)) saturate(1.3) !important; -webkit-backdrop-filter: blur(var(--aurora-blur)) saturate(1.3) !important; border-right: 1px solid rgba(255,255,255,.1) !important; }',
      '.aurora-glass { background-color: rgb(9 13 23 / var(--aurora-glass)) !important; }',
      '.aurora-glass-blur { backdrop-filter: blur(var(--aurora-blur)) saturate(1.25) !important; -webkit-backdrop-filter: blur(var(--aurora-blur)) saturate(1.25) !important; }',
      '#aurora-shell-bg { position: fixed; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; background: #060912; transition: filter .3s ease; }',
      '#aurora-shell-scrim { position: absolute; inset: 0; pointer-events: none; background: rgba(4,7,14,var(--aurora-dim)); box-shadow: inset 0 0 140px 30px rgba(0,0,0,.32); transition: background .25s ease; }',
      'html.aurora-typing #aurora-shell-scrim { background: rgba(4,7,14,min(1,calc(var(--aurora-dim) + .2))) !important; }',
      'html.aurora-focus #aurora-shell-scrim { background: rgba(4,7,14,min(1,calc(var(--aurora-dim) + .32))) !important; }',
      'html.aurora-focus #aurora-shell-bg { filter: saturate(.72) brightness(.86); }'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'aurora-shell-style';
    style.textContent = STYLE;
    (document.head || rootEl).appendChild(style);

    /* ---------- background layer ---------- */
    var layer = document.createElement('div');
    layer.id = 'aurora-shell-bg';
    var scrim = document.createElement('div');
    scrim.id = 'aurora-shell-scrim';
    layer.appendChild(scrim);
    rootEl.appendChild(layer);
    var engines = window.AuroraEngines.mount(layer, theme);

    function pushCssVars() {
      rootEl.style.setProperty('--aurora-glass', String(theme.glass));
      rootEl.style.setProperty('--aurora-blur', theme.blur + 'px');
      rootEl.style.setProperty('--aurora-dim', String(theme.dim));
      rootEl.style.setProperty('--aurora-accent', theme.accent);
    }
    pushCssVars();

    /* ---------- force dark theme so the app text stays readable ---------- */
    function forceDark() {
      if (rootEl.getAttribute('data-theme') !== 'dark') rootEl.setAttribute('data-theme', 'dark');
    }
    forceDark();
    try {
      new MutationObserver(forceDark).observe(rootEl, { attributes: true, attributeFilter: ['data-theme'] });
    } catch (e) {}
    setInterval(forceDark, 1500);

    /* ---------- glassify opaque dark-neutral surfaces ---------- */
    function oklabToRgb(L, A, B, alpha) {
      var l_ = L + 0.3963377774 * A + 0.2158037573 * B;
      var m_ = L - 0.1055613458 * A - 0.0638541728 * B;
      var s_ = L - 0.0894841775 * A - 1.2914855480 * B;
      var l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
      var r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
      var g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
      var b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
      function toSrgb(v) {
        v = Math.max(0, Math.min(1, v));
        return (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255;
      }
      return { r: toSrgb(r), g: toSrgb(g), b: toSrgb(b), a: alpha };
    }
    function parseColor(str) {
      if (!str) return null;
      str = String(str).trim();
      var m = str.match(/^rgba?\(([^)]+)\)$/);
      if (m) {
        var p = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
        if (p.length < 3) return null;
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
      }
      m = str.match(/^oklab\(([^)]+)\)$/);
      if (m) {
        var q = m[1].split(/[\s/]+/).filter(Boolean);
        if (q.length < 3) return null;
        return oklabToRgb(parseFloat(q[0]), parseFloat(q[1]), parseFloat(q[2]), q.length > 3 ? parseFloat(q[3]) : 1);
      }
      m = str.match(/^oklch\(([^)]+)\)$/);
      if (m) {
        var q2 = m[1].split(/[\s/]+/).filter(Boolean);
        if (q2.length < 3) return null;
        var rad = parseFloat(q2[2]) * Math.PI / 180;
        return oklabToRgb(parseFloat(q2[0]), parseFloat(q2[1]) * Math.cos(rad), parseFloat(q2[1]) * Math.sin(rad), q2.length > 3 ? parseFloat(q2[3]) : 1);
      }
      m = str.match(/^color\(srgb\s+([^)]+)\)$/);
      if (m) {
        var q3 = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
        if (q3.length < 3) return null;
        return { r: q3[0] * 255, g: q3[1] * 255, b: q3[2] * 255, a: q3.length > 3 ? q3[3] : 1 };
      }
      return null;
    }
    var SCAN_SKIP = { IMG: 1, VIDEO: 1, CANVAS: 1, SVG: 1, INPUT: 1, TEXTAREA: 1, IFRAME: 1, WEBVIEW: 1, SELECT: 1, OPTION: 1, STYLE: 1, SCRIPT: 1, LINK: 1, META: 1, HEAD: 1 };
    var scanTimer = 0;
    function scan() {
      scanTimer = 0;
      var body = document.body;
      if (!body) return;
      var vw = (window.innerWidth || 1) * (window.innerHeight || 1);
      var els;
      try { els = body.querySelectorAll('*'); } catch (e) { return; }
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (SCAN_SKIP[el.tagName]) continue;
        if (el.ownerSVGElement) continue;
        var cl = el.classList;
        if (cl.contains('aurora-glass')) continue;
        if (el.id === 'aurora-shell-bg' || el.id === 'aurora-shell-dock') continue;
        var r = el.getBoundingClientRect();
        var area = r.width * r.height;
        if (area < 300) continue;
        var cs = getComputedStyle(el);
        if (cs.backgroundImage !== 'none') continue;
        var c = parseColor(cs.backgroundColor);
        if (!c) continue;
        if (c.a < 0.85) continue;
        var mx = Math.max(c.r, c.g, c.b);
        var mn = Math.min(c.r, c.g, c.b);
        if (mx > 90 || (mx - mn) > 24) continue;
        cl.add('aurora-glass');
        if (area > vw * 0.04 && cs.backdropFilter === 'none') cl.add('aurora-glass-blur');
      }
    }
    function scheduleScan() {
      if (scanTimer) return;
      scanTimer = setTimeout(scan, 350);
    }
    function startObservers() {
      scan();
      try {
        new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
      } catch (e) {}
      setInterval(scan, 3000);
    }
    if (document.body) startObservers();
    else document.addEventListener('DOMContentLoaded', startObservers, { once: true });

    /* ---------- reading enhancement: auto dim while typing ---------- */
    function isEditable(el) {
      var guard = 0;
      while (el && guard++ < 20) {
        if (el.nodeType === 1) {
          var tag = el.tagName;
          if (tag === 'TEXTAREA' || tag === 'INPUT') return true;
          if (el.isContentEditable) return true;
          var ce = el.getAttribute && el.getAttribute('contenteditable');
          if (ce === 'true' || ce === '' || ce === 'plaintext-only') return true;
          var role = el.getAttribute && el.getAttribute('role');
          if (role === 'textbox') return true;
        }
        if (el.parentElement) el = el.parentElement;
        else if (el.getRootNode && el.getRootNode().host) el = el.getRootNode().host;
        else el = null;
      }
      return false;
    }
    function updateTypingClass() {
      var on = !!theme.autoDim && isEditable(document.activeElement);
      rootEl.classList.toggle('aurora-typing', on);
    }
    document.addEventListener('focusin', function (e) {
      if (e.target && e.target.id === 'aurora-shell-dock') return;
      updateTypingClass();
    }, true);
    document.addEventListener('focusout', function () {
      setTimeout(updateTypingClass, 40);
    }, true);

    /* ---------- interaction ---------- */
    document.addEventListener('pointermove', function (e) {
      if (e.target && e.target.id === 'aurora-shell-dock') return;
      engines.pointerMove(e.clientX, e.clientY);
    }, { capture: true, passive: true });
    document.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.id === 'aurora-shell-dock') return;
      engines.pointerMove(e.clientX, e.clientY);
      window.AuroraEngines.ripple(layer, e.clientX, e.clientY, theme.accent);
    }, true);
    window.addEventListener('mouseout', function (e) {
      if (!e.relatedTarget) engines.pointerLeave();
    }, true);
    window.addEventListener('blur', function () { engines.pointerLeave(); });

    /* ---------- in-app quick dock (shadow DOM, hotkey Alt+Shift+A) ---------- */
    var DOCK_PALETTES = [
      { name: '极光', accent: '#7cc4ff', colors: ['#2563eb', '#7c3aed', '#14b8a6'] },
      { name: '落日', accent: '#ff9e7a', colors: ['#f43f5e', '#fb923c', '#7c3aed'] },
      { name: '熔岩', accent: '#ffb07a', colors: ['#b91c1c', '#f97316', '#f59e0b'] },
      { name: '森野', accent: '#8ee08a', colors: ['#15803d', '#0e7490', '#65a30d'] },
      { name: '霓虹', accent: '#c9a6ff', colors: ['#8b5cf6', '#ec4899', '#2563eb'] },
      { name: '星云', accent: '#d8a8ff', colors: ['#312e81', '#7c3aed', '#ec4899'] },
      { name: '雨夜', accent: '#9ccbff', colors: ['#0ea5e9', '#6366f1', '#334155'] },
      { name: '月白', accent: '#d7e0ee', colors: ['#475569', '#64748b', '#334155'] }
    ];
    var DOCK_PRESETS = [
      { id: 'aurora-shader', name: '极光', engine: 'shader', variant: 'aurora', palette: 0 },
      { id: 'nebula-shader', name: '星云', engine: 'shader', variant: 'nebula', palette: 5 },
      { id: 'plasma-shader', name: '熔岩流', engine: 'shader', variant: 'plasma', palette: 2 },
      { id: 'grad-aurora', name: '极光渐变', engine: 'gradient', variant: '', palette: 0 },
      { id: 'grad-sunset', name: '落日渐变', engine: 'gradient', variant: '', palette: 1 },
      { id: 'stars', name: '星野', engine: 'particles', variant: 'stars', palette: 5 },
      { id: 'net', name: '神经网络', engine: 'particles', variant: 'net', palette: 4 },
      { id: 'rain', name: '雨窗', engine: 'rain', variant: '', palette: 6 },
      { id: 'bokeh', name: '光斑', engine: 'particles', variant: 'bokeh', palette: 0 },
      { id: 'grad-forest', name: '森野渐变', engine: 'gradient', variant: '', palette: 3 },
      { id: 'grad-neon', name: '霓虹渐变', engine: 'gradient', variant: '', palette: 4 },
      { id: 'grad-moon', name: '月夜', engine: 'gradient', variant: '', palette: 7 }
    ];
    var dock = null; // { host, shadow, panel, fab, sync }
    var focusMode = false;
    var reportTimer = 0;
    var pendingReport = null;

    function reportPatchNow(patch) {
      try {
        if (typeof window.__auroraShellReport === 'function') {
          window.__auroraShellReport(JSON.stringify({ type: 'apply', patch: patch }));
        }
      } catch (e) {}
    }
    function queueReport(patch, immediate) {
      pendingReport = Object.assign({}, pendingReport || {}, patch);
      if (immediate) {
        clearTimeout(reportTimer);
        var p = pendingReport;
        pendingReport = null;
        reportPatchNow(p);
        return;
      }
      if (reportTimer) return;
      reportTimer = setTimeout(function () {
        reportTimer = 0;
        var p = pendingReport;
        pendingReport = null;
        if (p) reportPatchNow(p);
      }, 140);
    }

    function dockApply(patch, reportImmediate) {
      window.__auroraShell.apply(patch);
      queueReport(patch, reportImmediate);
    }

    function setFocusMode(v) {
      focusMode = !!v;
      rootEl.classList.toggle('aurora-focus', focusMode);
      if (dock && dock.sync) dock.sync();
    }

    function buildDock() {
      if (dock) return dock;
      var host = document.createElement('div');
      host.id = 'aurora-shell-dock';
      var shadow = host.attachShadow({ mode: 'open' });
      var css = [
        ':host { all: initial; }',
        '* { box-sizing: border-box; }',
        '.fab { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--accent, #7cc4ff); background: rgba(9,13,24,.78); color: #eef3ff; font: 17px/1 "Segoe UI Symbol", "Segoe UI", sans-serif; cursor: pointer; display: grid; place-items: center; box-shadow: 0 0 0 3px rgba(124,196,255,.16), 0 8px 28px rgba(0,0,0,.4); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); opacity: .82; transition: opacity .15s, transform .15s, border-color .15s; }',
        '.fab:hover { opacity: 1; transform: scale(1.06); border-color: var(--accent, #7cc4ff); }',
        '.tip { position: fixed; right: 64px; bottom: 22px; z-index: 2147483000; pointer-events: none; padding: 6px 11px; border-radius: 999px; background: rgba(9,13,24,.82); border: 1px solid rgba(255,255,255,.16); color: #eef3ff; font: 11px/1 Inter, "Microsoft YaHei", "PingFang SC", sans-serif; box-shadow: 0 8px 24px rgba(0,0,0,.35); backdrop-filter: blur(14px); transition: opacity .4s; }',
        '.tip.gone { opacity: 0; }',
        '.tip[hidden] { display: none; }',
        '.panel { position: fixed; right: 18px; bottom: 60px; z-index: 2147483000; width: 296px; max-height: min(78vh, 590px); overflow-y: auto; padding: 12px; border-radius: 16px; border: 1px solid rgba(255,255,255,.14); background: rgba(8,12,22,.74); color: #eef3ff; font: 12px/1.4 Inter, "Microsoft YaHei", "PingFang SC", system-ui, sans-serif; box-shadow: 0 22px 64px rgba(0,0,0,.55); backdrop-filter: blur(24px) saturate(1.3); -webkit-backdrop-filter: blur(24px) saturate(1.3); scrollbar-width: thin; }',
        '.panel[hidden] { display: none; }',
        '.panel::-webkit-scrollbar { width: 6px; } .panel::-webkit-scrollbar-thumb { background: rgba(255,255,255,.16); border-radius: 99px; }',
        '.head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }',
        '.title { font: 600 10px/1 "Segoe UI", sans-serif; letter-spacing: .16em; color: rgba(238,243,255,.55); }',
        '.close { border: 0; background: rgba(255,255,255,.08); color: rgba(238,243,255,.75); width: 24px; height: 24px; border-radius: 8px; cursor: pointer; font-size: 15px; line-height: 1; } .close:hover { background: rgba(255,255,255,.16); color: #fff; }',
        '.label { display: flex; justify-content: space-between; align-items: baseline; margin: 10px 0 6px; font: 600 9.5px/1 "Segoe UI", sans-serif; letter-spacing: .1em; color: rgba(238,243,255,.48); text-transform: uppercase; }',
        '.label span { font-weight: 400; letter-spacing: 0; text-transform: none; font-size: 10.5px; color: rgba(238,243,255,.45); font-family: Consolas, monospace; }',
        '.presets { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 5px; }',
        '.preset { border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04); color: rgba(238,243,255,.78); border-radius: 8px; padding: 6px 4px; font: 500 11px/1.15 inherit; font-family: inherit; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background .12s, border-color .12s, color .12s; }',
        '.preset:hover { background: rgba(255,255,255,.1); color: #fff; }',
        '.preset[aria-pressed="true"] { border-color: var(--accent, #7cc4ff); background: rgba(124,196,255,.18); color: #fff; }',
        '.pals { display: flex; gap: 8px; flex-wrap: wrap; }',
        '.pal { width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; padding: 0; cursor: pointer; background: conic-gradient(from 210deg, var(--s1), var(--s2), var(--s3), var(--s1)); box-shadow: inset 0 0 0 2px rgba(8,12,22,.55); }',
        '.pal[aria-pressed="true"] { border-color: #fff; box-shadow: 0 0 0 2px rgba(124,196,255,.45), inset 0 0 0 2px rgba(8,12,22,.55); }',
        '.slider { margin-bottom: 7px; }',
        '.slider .row { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 2px; color: rgba(238,243,255,.72); font-size: 11.5px; }',
        '.slider output { color: rgba(238,243,255,.45); font: 10.5px/1 Consolas, monospace; }',
        'input[type="range"] { -webkit-appearance: none; appearance: none; width: 100%; height: 16px; background: transparent; cursor: pointer; margin: 0; }',
        'input[type="range"]::-webkit-slider-runnable-track { height: 3px; border-radius: 99px; background: linear-gradient(90deg, var(--accent, #7cc4ff), rgba(255,255,255,.16)); }',
        'input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 12px; height: 12px; border-radius: 50%; background: #fff; margin-top: -4.5px; box-shadow: 0 0 0 3px rgba(124,196,255,.3); }',
        '.toggles { display: flex; gap: 6px; flex-wrap: wrap; }',
        '.tog { flex: 1 1 46%; border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04); color: rgba(238,243,255,.78); border-radius: 9px; padding: 7px 6px; font: 500 11px/1.15 inherit; font-family: inherit; cursor: pointer; }',
        '.tog:hover { background: rgba(255,255,255,.1); color: #fff; }',
        '.tog[aria-pressed="true"] { border-color: var(--accent, #7cc4ff); background: rgba(124,196,255,.18); color: #fff; }',
        '.foot { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,.08); color: rgba(238,243,255,.38); font-size: 10px; line-height: 1.55; }',
        '.status { margin-top: 8px; font-size: 10.5px; color: rgba(238,243,255,.45); min-height: 14px; }'
      ].join('\n');
      shadow.innerHTML =
        '<style>' + css + '</style>' +
        '<button class="fab" type="button" title="Aurora Shell（Alt+Shift+A）" aria-label="打开 Aurora Shell 快捷面板">✦</button>' +
        '<div class="tip">Aurora Dock 已就绪 · 按 Alt+Shift+A 打开</div>' +
        '<div class="panel" hidden>' +
          '<div class="head"><span class="title">AURORA SHELL</span><button class="close" type="button" aria-label="关闭">×</button></div>' +
          '<div class="label">壁纸</div><div class="presets"></div>' +
          '<div class="label">配色 <span class="pal-name"></span></div><div class="pals"></div>' +
          '<div class="label">画质与可读性</div>' +
          '<div class="slider" data-k="blur"><div class="row"><span>面板模糊</span><output></output></div><input type="range" min="0" max="32" step="1"></div>' +
          '<div class="slider" data-k="dim"><div class="row"><span>背景遮暗</span><output></output></div><input type="range" min="0" max="70" step="1"></div>' +
          '<div class="slider" data-k="glass"><div class="row"><span>面板不透明度</span><output></output></div><input type="range" min="10" max="90" step="1"></div>' +
          '<div class="slider" data-k="speed"><div class="row"><span>动画速度</span><output></output></div><input type="range" min="0" max="2" step="0.1"></div>' +
          '<div class="toggles">' +
            '<button class="tog" data-tog="autoDim" type="button">自动遮暗</button>' +
            '<button class="tog" data-tog="focus" type="button">专注模式</button>' +
          '</div>' +
          '<div class="status"></div>' +
          '<div class="foot">Alt+Shift+A 开合面板 · Alt+Shift+F 专注模式<br>更完整的壁纸/上传/主题库请打开 Aurora Shell 控制台</div>' +
        '</div>';
      rootEl.appendChild(host);

      var fab = shadow.querySelector('.fab');
      var tip = shadow.querySelector('.tip');
      setTimeout(function () {
        if (!tip || tip.hidden) return;
        tip.classList.add('gone');
        setTimeout(function () { tip.hidden = true; }, 450);
      }, 5000);
      var panel = shadow.querySelector('.panel');
      var closeBtn = shadow.querySelector('.close');
      var presetsEl = shadow.querySelector('.presets');
      var palsEl = shadow.querySelector('.pals');
      var palNameEl = shadow.querySelector('.pal-name');
      var statusEl = shadow.querySelector('.status');
      var toggles = shadow.querySelectorAll('.tog');
      var sliders = {};
      ['blur', 'dim', 'glass', 'speed'].forEach(function (k) {
        var wrap = shadow.querySelector('.slider[data-k="' + k + '"]');
        sliders[k] = { input: wrap.querySelector('input'), out: wrap.querySelector('output') };
      });

      // Keep Codex from reacting to clicks/typing inside the dock. Bubble phase only,
      // so controls inside the shadow root still receive their own events.
      ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'keydown', 'keyup'].forEach(function (evt) {
        host.addEventListener(evt, function (e) { e.stopPropagation(); }, false);
      });

      function setOpen(open) {
        panel.hidden = !open;
        if (open && tip && !tip.hidden) { tip.classList.add('gone'); tip.hidden = true; }
        fab.textContent = open ? '×' : '✦';
        fab.title = open ? '关闭 Aurora Shell 面板（Alt+Shift+A）' : 'Aurora Shell（Alt+Shift+A）';
        fab.setAttribute('aria-label', open ? '关闭 Aurora Shell 快捷面板' : '打开 Aurora Shell 快捷面板');
        if (open && dock.sync) dock.sync();
      }

      fab.addEventListener('click', function () { setOpen(panel.hidden); });
      closeBtn.addEventListener('click', function () { setOpen(false); });

      DOCK_PRESETS.forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'preset'; b.dataset.preset = p.id; b.textContent = p.name;
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () {
          var pal = DOCK_PALETTES[p.palette] || DOCK_PALETTES[0];
          dockApply({
            presetId: p.id, palette: p.palette, engine: p.engine, variant: p.variant,
            colors: pal.colors.slice(), accent: pal.accent
          }, true);
          statusEl.textContent = '壁纸：' + p.name;
        });
        presetsEl.appendChild(b);
      });

      DOCK_PALETTES.forEach(function (p, idx) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pal'; b.title = p.name; b.dataset.pal = String(idx);
        b.setAttribute('aria-label', '配色：' + p.name);
        b.style.setProperty('--s1', p.colors[0]);
        b.style.setProperty('--s2', p.colors[1]);
        b.style.setProperty('--s3', p.colors[2]);
        b.addEventListener('click', function () {
          dockApply({ presetId: null, palette: idx, colors: p.colors.slice(), accent: p.accent }, true);
          statusEl.textContent = '配色：' + p.name;
        });
        palsEl.appendChild(b);
      });

      Object.keys(sliders).forEach(function (k) {
        var s = sliders[k];
        s.input.addEventListener('input', function () {
          var v = Number(s.input.value);
          var patch = {};
          if (k === 'dim' || k === 'glass') patch[k] = v / 100;
          else patch[k] = v;
          dockApply(patch, false);
        });
      });

      toggles.forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.tog === 'autoDim') {
            var v = !theme.autoDim;
            dockApply({ autoDim: v }, true);
            statusEl.textContent = v ? '已开启输入时自动加深遮暗' : '已关闭自动遮暗';
          } else if (b.dataset.tog === 'focus') {
            setFocusMode(!focusMode);
            statusEl.textContent = focusMode ? '专注模式已开启：壁纸变暗、遮罩加深' : '专注模式已关闭';
          }
          if (dock.sync) dock.sync();
        });
      });

      dock = {
        host: host, shadow: shadow, panel: panel, fab: fab,
        setOpen: setOpen,
        sync: function () {
          var visible = theme.dock !== false;
          host.style.display = visible ? '' : 'none';
          if (!visible) { panel.hidden = true; return; }
          host.style.setProperty('--accent', theme.accent || '#7cc4ff');
          var pbtn = presetsEl.querySelectorAll('.preset');
          for (var i = 0; i < pbtn.length; i++) pbtn[i].setAttribute('aria-pressed', String((theme.presetId || null) === pbtn[i].dataset.preset));
          var cbtn = palsEl.querySelectorAll('.pal');
          for (var j = 0; j < cbtn.length; j++) cbtn[j].setAttribute('aria-pressed', String(Number(cbtn[j].dataset.pal) === theme.palette));
          palNameEl.textContent = (theme.palette >= 0 && DOCK_PALETTES[theme.palette]) ? DOCK_PALETTES[theme.palette].name : '自定义';
          sliders.blur.input.value = String(Math.round(theme.blur)); sliders.blur.out.textContent = Math.round(theme.blur) + ' px';
          sliders.dim.input.value = String(Math.round(theme.dim * 100)); sliders.dim.out.textContent = Math.round(theme.dim * 100) + '%';
          sliders.glass.input.value = String(Math.round(theme.glass * 100)); sliders.glass.out.textContent = Math.round(theme.glass * 100) + '%';
          sliders.speed.input.value = String(theme.speed); sliders.speed.out.textContent = theme.speed <= 0.01 ? '暂停' : theme.speed.toFixed(1) + '×';
          for (var t = 0; t < toggles.length; t++) {
            var on = toggles[t].dataset.tog === 'autoDim' ? !!theme.autoDim : focusMode;
            toggles[t].setAttribute('aria-pressed', String(on));
          }
        }
      };
      dock.sync();
      return dock;
    }

    function ensureDock() {
      if (!dock) buildDock();
      if (dock) {
        dock.host.style.display = theme.dock === false ? 'none' : '';
        if (theme.dock === false && dock.panel) {
          dock.panel.hidden = true;
          dock.fab.textContent = '✦';
        }
        dock.sync();
      } else if (theme.dock !== false) {
        buildDock();
      }
    }

    document.addEventListener('keydown', function (e) {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      var key = String(e.key || '').toLowerCase();
      if (key === 'a' || e.code === 'KeyA') {
        e.preventDefault(); e.stopPropagation();
        if (theme.dock === false) return;
        ensureDock();
        if (dock) dock.setOpen(dock.panel.hidden);
      } else if (key === 'f' || e.code === 'KeyF') {
        e.preventDefault(); e.stopPropagation();
        setFocusMode(!focusMode);
      }
    }, true);

    /* ---------- public API ---------- */
    var pendingChunks = [];
    var pendingMedia = null;
    var lastBlobUrl = null;

    function applyTheme(t) {
      if (!t || typeof t !== 'object') return;
      if (t.presetId !== undefined) theme.presetId = t.presetId;
      if (typeof t.palette === 'number') theme.palette = t.palette;
      if (t.engine) theme.engine = t.engine;
      if (t.variant !== undefined) theme.variant = t.variant;
      if (t.colors && t.colors.length >= 3) theme.colors = t.colors;
      if (t.accent) theme.accent = t.accent;
      if (typeof t.speed === 'number') theme.speed = t.speed;
      if (typeof t.blur === 'number') theme.blur = t.blur;
      if (typeof t.dim === 'number') theme.dim = t.dim;
      if (typeof t.glass === 'number') theme.glass = t.glass;
      if (t.autoDim !== undefined) theme.autoDim = !!t.autoDim;
      if (t.dock !== undefined) theme.dock = !!t.dock;
      if (t.media) {
        if (t.media.id && !t.media.url) {
          // id-based media is streamed in afterwards via beginMedia/mediaChunk/endMedia
        } else {
          if (lastBlobUrl && t.media.url !== lastBlobUrl) {
            try { URL.revokeObjectURL(lastBlobUrl); } catch (e) {}
            lastBlobUrl = null;
          }
          theme.media = { url: t.media.url || null, type: t.media.type || 'image' };
        }
      }
      pushCssVars();
      engines.apply({
        engine: theme.engine,
        variant: theme.variant,
        colors: theme.colors,
        accent: theme.accent,
        speed: theme.speed,
        media: theme.media
      });
      updateTypingClass();
      ensureDock();
      scheduleScan();
    }

    window.__auroraShell = {
      version: 4,
      apply: applyTheme,
      beginMedia: function (type, name, mime) {
        pendingChunks = [];
        pendingMedia = { type: type === 'video' ? 'video' : 'image', name: name || '', mime: mime || '' };
      },
      mediaChunk: function (b64) {
        if (!pendingMedia) return;
        var bin = atob(b64);
        var len = bin.length;
        var arr = new Uint8Array(len);
        for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
        pendingChunks.push(arr);
      },
      endMedia: function () {
        if (!pendingMedia) return;
        var mime = pendingMedia.mime || (pendingMedia.type === 'video' ? 'video/mp4' : 'image/png');
        var blob;
        try { blob = new Blob(pendingChunks, { type: mime }); } catch (e) { pendingChunks = []; pendingMedia = null; return; }
        pendingChunks = [];
        var url = URL.createObjectURL(blob);
        if (lastBlobUrl) { try { URL.revokeObjectURL(lastBlobUrl); } catch (e) {} }
        lastBlobUrl = url;
        theme.media = { url: url, type: pendingMedia.type };
        pendingMedia = null;
        engines.apply({
          engine: theme.engine,
          variant: theme.variant,
          colors: theme.colors,
          accent: theme.accent,
          speed: theme.speed,
          media: theme.media
        });
        ensureDock();
      },
      rescan: scan,
      toggleDock: function () {
        ensureDock();
        if (dock) dock.setOpen(dock.panel.hidden);
      },
      toggleFocus: function () { setFocusMode(!focusMode); },
      getTheme: function () { return JSON.parse(JSON.stringify(theme)); }
    };

    ensureDock();
    return true;
  }

  if (!boot()) {
    var tries = 0;
    var timer = setInterval(function () {
      if (boot() || ++tries > 300) clearInterval(timer);
    }, 10);
  }
})();
