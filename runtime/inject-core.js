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
      engine: initial.engine || 'shader',
      variant: initial.variant || 'aurora',
      colors: initial.colors || ['#2563eb', '#7c3aed', '#14b8a6'],
      accent: initial.accent || '#7cc4ff',
      speed: (typeof initial.speed === 'number') ? initial.speed : 1,
      blur: (typeof initial.blur === 'number') ? initial.blur : 10,
      dim: (typeof initial.dim === 'number') ? initial.dim : 0.22,
      glass: (typeof initial.glass === 'number') ? initial.glass : 0.38,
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
      '#aurora-shell-bg { position: fixed; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; background: #060912; }',
      '#aurora-shell-scrim { position: absolute; inset: 0; pointer-events: none; background: rgba(4,7,14,var(--aurora-dim)); box-shadow: inset 0 0 140px 30px rgba(0,0,0,.32); }'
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
        if (el.id === 'aurora-shell-bg') continue;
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

    /* ---------- interaction ---------- */
    document.addEventListener('pointermove', function (e) {
      engines.pointerMove(e.clientX, e.clientY);
    }, { capture: true, passive: true });
    document.addEventListener('pointerdown', function (e) {
      engines.pointerMove(e.clientX, e.clientY);
      window.AuroraEngines.ripple(layer, e.clientX, e.clientY, theme.accent);
    }, true);
    window.addEventListener('mouseout', function (e) {
      if (!e.relatedTarget) engines.pointerLeave();
    }, true);
    window.addEventListener('blur', function () { engines.pointerLeave(); });

    /* ---------- public API ---------- */
    var pendingChunks = [];
    var pendingMedia = null;
    var lastBlobUrl = null;
    window.__auroraShell = {
      version: 3,
      apply: function (t) {
        if (!t || typeof t !== 'object') return;
        if (t.engine) theme.engine = t.engine;
        if (t.variant !== undefined) theme.variant = t.variant;
        if (t.colors && t.colors.length >= 3) theme.colors = t.colors;
        if (t.accent) theme.accent = t.accent;
        if (typeof t.speed === 'number') theme.speed = t.speed;
        if (typeof t.blur === 'number') theme.blur = t.blur;
        if (typeof t.dim === 'number') theme.dim = t.dim;
        if (typeof t.glass === 'number') theme.glass = t.glass;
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
        scheduleScan();
      },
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
      },
      rescan: scan,
      getTheme: function () { return JSON.parse(JSON.stringify(theme)); }
    };
    return true;
  }

  if (!boot()) {
    var tries = 0;
    var timer = setInterval(function () {
      if (boot() || ++tries > 300) clearInterval(timer);
    }, 10);
  }
})();
