/* Aurora Shell wallpaper engines — shared by the control panel preview and the injected Codex renderer. */
(function (global) {
  'use strict';

  var STYLE_ID = 'aurora-engines-style';
  var CSS = [
    '.ags-grad{position:absolute;inset:0;overflow:hidden;background:#060912}',
    '.ags-blob{position:absolute;width:62vmax;height:62vmax;border-radius:50%;filter:blur(72px);opacity:.72;mix-blend-mode:screen;will-change:transform;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate}',
    '.ags-b1{background:var(--c1,#2563eb);top:-28vmax;left:-18vmax;animation-name:ags-drift1;animation-duration:var(--d1,26s)}',
    '.ags-b2{background:var(--c2,#7c3aed);bottom:-30vmax;right:-20vmax;animation-name:ags-drift2;animation-duration:var(--d2,32s)}',
    '.ags-b3{background:var(--c3,#14b8a6);top:4vmax;right:-14vmax;opacity:.55;animation-name:ags-drift3;animation-duration:var(--d3,38s)}',
    '.ags-b4{background:var(--c4,#7cc4ff);bottom:-20vmax;left:12vmax;opacity:.34;animation-name:ags-drift4;animation-duration:var(--d4,29s)}',
    '.ags-grad.ags-paused .ags-blob{animation-play-state:paused}',
    '@keyframes ags-drift1{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(16vw,12vh,0) scale(1.18)}}',
    '@keyframes ags-drift2{from{transform:translate3d(0,0,0) scale(1.05)}to{transform:translate3d(-18vw,-10vh,0) scale(.92)}}',
    '@keyframes ags-drift3{from{transform:translate3d(0,0,0) rotate(0deg) scale(.95)}to{transform:translate3d(-10vw,16vh,0) rotate(40deg) scale(1.15)}}',
    '@keyframes ags-drift4{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-14vw,-14vh,0) scale(1.2)}}',
    '.ags-media{position:absolute;inset:0;overflow:hidden;background:#060912}',
    '.ags-media img,.ags-media video{width:100%;height:100%;object-fit:cover;display:block;transform:scale(1.03)}',
    '.ags-media-ph{width:100%;height:100%;background:radial-gradient(60% 70% at 18% 20%,var(--c1,#2563eb) 0%,transparent 65%),radial-gradient(55% 65% at 85% 30%,var(--c2,#7c3aed) 0%,transparent 65%),radial-gradient(70% 60% at 50% 95%,var(--c3,#14b8a6) 0%,transparent 70%),radial-gradient(40% 40% at 70% 70%,var(--c4,#7cc4ff) 0%,transparent 70%),#060912}',
    '.ags-canvas{position:absolute;inset:0;width:100%;height:100%;display:block}',
    '.ags-ripple{position:absolute;border-radius:50%;border:2px solid rgba(255,255,255,.9);pointer-events:none;box-sizing:border-box}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  var DEFAULTS = {
    engine: 'shader',
    variant: 'aurora',
    colors: ['#2563eb', '#7c3aed', '#14b8a6'],
    accent: '#7cc4ff',
    speed: 1,
    media: { url: null, type: 'image' }
  };
  var reduceMotion = false;
  try { reduceMotion = global.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function hexToRgb(hex) {
    var h = String(hex || '#7cc4ff').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) n = 0x7cc4ff;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbStr(hex) { return hexToRgb(hex).join(','); }

  /* ---------------- engines ---------------- */

  function gradientEngine(layer, api) {
    var root = document.createElement('div');
    root.className = 'ags-grad';
    root.innerHTML = '<div class="ags-blob ags-b1"></div><div class="ags-blob ags-b2"></div><div class="ags-blob ags-b3"></div><div class="ags-blob ags-b4"></div>';
    layer.appendChild(root);
    return {
      update: function () {
        var t = api.theme();
        root.style.setProperty('--c1', t.colors[0]);
        root.style.setProperty('--c2', t.colors[1]);
        root.style.setProperty('--c3', t.colors[2]);
        root.style.setProperty('--c4', t.accent);
        var sp = api.effSpeed();
        root.classList.toggle('ags-paused', sp <= 0.01);
        var dur = 26 / Math.max(sp, 0.2);
        root.style.setProperty('--d1', dur + 's');
        root.style.setProperty('--d2', (dur * 1.25) + 's');
        root.style.setProperty('--d3', (dur * 1.5) + 's');
        root.style.setProperty('--d4', (dur * 1.1) + 's');
      },
      destroy: function () { root.remove(); }
    };
  }

  function particlesEngine(layer, api, variant) {
    var canvas = document.createElement('canvas');
    canvas.className = 'ags-canvas';
    layer.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var w = 1, h = 1, parts = [], sprites = [], raf = 0, lastDraw = 0, lastT = 0, tSec = 0;
    var accentRgb = '124,196,255';
    var isStars = variant === 'stars';
    var isNet = variant === 'net';
    var cfg = isStars ? { count: 120, rMin: 1.4, rMax: 6, vmax: 5 }
      : isNet ? { count: 34, rMin: 9, rMax: 16, vmax: 34 }
        : { count: 42, rMin: 14, rMax: 58, vmax: 15 };

    function buildSprites() {
      var p = api.theme();
      accentRgb = rgbStr(p.accent);
      var cols = p.colors.concat([p.accent]);
      if (isStars) cols = cols.concat(['#ffffff']);
      sprites = cols.map(function (hex) {
        var c = document.createElement('canvas');
        c.width = 64; c.height = 64;
        var g = c.getContext('2d');
        var rgb = rgbStr(hex);
        var grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, 'rgba(' + rgb + ', .95)');
        grd.addColorStop(.35, 'rgba(' + rgb + ', .45)');
        grd.addColorStop(1, 'rgba(' + rgb + ', 0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        return c;
      });
    }
    function seed() {
      parts = [];
      var sw = Math.max(1, sprites.length);
      for (var i = 0; i < cfg.count; i++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = cfg.vmax * (0.35 + Math.random() * 0.65);
        parts.push({
          x: Math.random() * w, y: Math.random() * h,
          r: cfg.rMin + Math.pow(Math.random(), 1.8) * (cfg.rMax - cfg.rMin),
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          c: Math.floor(Math.random() * sw),
          a: isStars ? 0.35 + Math.random() * 0.6 : 0.18 + Math.random() * 0.42,
          ph: Math.random() * Math.PI * 2,
          glow: 0
        });
      }
    }
    function resize() {
      var r = layer.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var dpr = Math.min(global.devicePixelRatio || 1, 1.5);
      w = r.width; h = r.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!parts.length) seed();
    }
    function draw(dt) {
      ctx.fillStyle = isStars ? '#050916' : '#060912';
      ctx.fillRect(0, 0, w, h);
      var sp = api.effSpeed();
      var moving = sp > 0.01;
      if (moving) tSec += dt * sp * (isStars ? 0.6 : 0.35);
      var ptr = api.pointer();
      for (var i = 0; i < parts.length; i++) {
        var q = parts[i];
        if (moving) {
          q.x += q.vx * dt * sp;
          q.y += q.vy * dt * sp;
        }
        if (ptr.active) {
          var dx = q.x - ptr.x, dy = q.y - ptr.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 1;
          var R = isStars ? 130 : 190;
          if (d < R) {
            var f = 1 - d / R;
            if (isStars) {
              q.glow = f;
            } else {
              q.x += (dx / d) * f * (isNet ? 90 : 70) * dt;
              q.y += (dy / d) * f * (isNet ? 90 : 70) * dt;
            }
          } else if (isStars) {
            q.glow = 0;
          }
        } else if (isStars) {
          q.glow = 0;
        }
        if (moving || ptr.active) {
          if (q.x < -80) q.x = w + 80;
          if (q.x > w + 80) q.x = -80;
          if (q.y < -80) q.y = h + 80;
          if (q.y > h + 80) q.y = -80;
        }
      }
      if (isNet) {
        var linkDist = 168;
        ctx.lineWidth = 1;
        for (var a = 0; a < parts.length; a++) {
          for (var b = a + 1; b < parts.length; b++) {
            var ddx = parts[a].x - parts[b].x;
            var ddy = parts[a].y - parts[b].y;
            var d2 = ddx * ddx + ddy * ddy;
            if (d2 < linkDist * linkDist) {
              var alpha = (1 - Math.sqrt(d2) / linkDist) * 0.38;
              ctx.strokeStyle = 'rgba(' + accentRgb + ',' + alpha.toFixed(3) + ')';
              ctx.beginPath();
              ctx.moveTo(parts[a].x, parts[a].y);
              ctx.lineTo(parts[b].x, parts[b].y);
              ctx.stroke();
            }
          }
        }
        if (ptr.active) {
          var pr = 195;
          for (var k = 0; k < parts.length; k++) {
            var pdx = parts[k].x - ptr.x, pdy = parts[k].y - ptr.y;
            var pd = Math.sqrt(pdx * pdx + pdy * pdy);
            if (pd < pr) {
              var pa = (1 - pd / pr) * 0.7;
              ctx.strokeStyle = 'rgba(' + accentRgb + ',' + pa.toFixed(3) + ')';
              ctx.beginPath();
              ctx.moveTo(ptr.x, ptr.y);
              ctx.lineTo(parts[k].x, parts[k].y);
              ctx.stroke();
            }
          }
          ctx.fillStyle = 'rgba(' + accentRgb + ',.9)';
          ctx.beginPath();
          ctx.arc(ptr.x, ptr.y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        var pulse = isStars
          ? 0.6 + 0.4 * Math.sin(tSec * 2.2 + p.ph)
          : 0.78 + 0.22 * Math.sin(tSec * 1.6 + p.ph);
        ctx.globalAlpha = Math.min(1, p.a * pulse * (isStars ? 1 + p.glow * 2.2 : 1));
        var r = isStars ? p.r * (1 + p.glow * 0.8) : p.r;
        ctx.drawImage(sprites[p.c % sprites.length], p.x - r, p.y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    }
    function loop(t) {
      raf = requestAnimationFrame(loop);
      if (document.hidden) { lastT = t; return; }
      if (t - lastDraw < 33) return;
      lastT = t; lastDraw = t;
      if (api.effSpeed() <= 0.01 && !api.pointer().active) return;
      var dt = Math.min(0.08, (t - lastT) / 1000 || 0.016);
      draw(dt);
    }
    function onResize() { resize(); draw(0.016); }
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (ro) ro.observe(layer); else global.addEventListener('resize', onResize);
    resize();
    buildSprites();
    seed();
    draw(0.016);
    raf = requestAnimationFrame(loop);
    return {
      update: function () { buildSprites(); draw(0.016); },
      destroy: function () {
        cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        global.removeEventListener('resize', onResize);
        canvas.remove();
      }
    };
  }

  function shaderEngine(layer, api, variant) {
    var canvas = document.createElement('canvas');
    canvas.className = 'ags-canvas';
    layer.appendChild(canvas);
    var gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }) || canvas.getContext('experimental-webgl');
    if (!gl) { canvas.remove(); return gradientEngine(layer, api); }
    var modeVal = variant === 'plasma' ? 1 : variant === 'nebula' ? 2 : 0;

    var VS = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';
    var FS = [
      'precision highp float;',
      'uniform vec2 uRes; uniform float uTime; uniform float uMode; uniform vec2 uMouse; uniform float uMouseOn;',
      'uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform vec3 uAcc;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
      '  float a = hash(i); float b = hash(i + vec2(1.0, 0.0)); float c = hash(i + vec2(0.0, 1.0)); float d = hash(i + vec2(1.0, 1.0));',
      '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
      'float fbm(vec2 p){ float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);',
      '  for (int i = 0; i < 4; i++) { v += a * noise(p); p = m * p; a *= 0.5; } return v; }',
      'void main(){',
      '  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;',
      '  float t = uTime * 0.055;',
      '  vec3 col = vec3(0.0);',
      '  if (uMode < 0.5) {',
      '    vec2 q = vec2(fbm(uv * 1.6 + vec2(0.0, t)), fbm(uv * 1.6 + vec2(5.2, -t)));',
      '    float f = fbm(uv * 2.1 + 2.2 * q + vec2(t * 0.6, -t * 0.3));',
      '    col = mix(uC1, uC2, smoothstep(0.15, 0.85, f));',
      '    col = mix(col, uC3, smoothstep(0.45, 0.98, fbm(uv * 1.3 + q * 1.6 + vec2(-t * 0.4, t * 0.5))));',
      '    col *= 0.5 + 0.6 * f;',
      '  } else if (uMode < 1.5) {',
      '    float f = fbm(uv * 1.8 + vec2(t * 0.8, -t * 0.5));',
      '    vec2 c = uv + 0.45 * vec2(fbm(uv * 2.0 + t * 1.2), fbm(uv * 2.0 - vec2(3.7, t * 1.1)));',
      '    float ring = 0.5 + 0.5 * sin(length(c) * 5.0 - t * 3.0 + f * 3.0);',
      '    col = mix(uC1, uC2, smoothstep(0.2, 0.8, ring));',
      '    col = mix(col, uC3, smoothstep(0.55, 0.95, f) * 0.75);',
      '    col *= 0.5 + 0.55 * f;',
      '  } else {',
      '    float n = fbm(uv * 1.9 + vec2(t * 0.35, t * 0.2));',
      '    float m = fbm(uv * 3.0 + n * 2.2 + vec2(-t * 0.3, t * 0.4));',
      '    col = mix(uC1 * 0.75, uC2, smoothstep(0.25, 0.9, n));',
      '    col = mix(col, uC3, smoothstep(0.5, 0.95, m) * 0.8);',
      '    float seed = hash(floor(uv * 170.0));',
      '    float star = step(0.994, seed);',
      '    col += vec3(0.9, 0.95, 1.0) * star * (0.55 + 0.45 * sin(uTime * 2.0 + seed * 200.0));',
      '    col *= 0.55 + 0.6 * n;',
      '  }',
      '  float md = distance(uv, uMouse);',
      '  float pg = exp(-md * 4.5) * uMouseOn;',
      '  col += uAcc * pg * 0.38;',
      '  col += vec3(1.0) * pow(pg, 3.0) * 0.3;',
      '  col *= 1.0 - 0.4 * dot(uv, uv);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}'
    ].join('\n');

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    }
    var vs = compile(gl.VERTEX_SHADER, VS);
    var fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) { canvas.remove(); return gradientEngine(layer, api); }
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); return gradientEngine(layer, api); }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var uRes = gl.getUniformLocation(prog, 'uRes');
    var uTime = gl.getUniformLocation(prog, 'uTime');
    var uMode = gl.getUniformLocation(prog, 'uMode');
    var uMouse = gl.getUniformLocation(prog, 'uMouse');
    var uMouseOn = gl.getUniformLocation(prog, 'uMouseOn');
    var uC1 = gl.getUniformLocation(prog, 'uC1');
    var uC2 = gl.getUniformLocation(prog, 'uC2');
    var uC3 = gl.getUniformLocation(prog, 'uC3');
    var uAcc = gl.getUniformLocation(prog, 'uAcc');

    var simT = 0, raf = 0, lastDraw = 0, lastT = 0, dirty = true;
    var mX = 0, mY = 0, mOn = 0;

    function hex3(hex) {
      var p = hexToRgb(hex);
      return [p[0] / 255, p[1] / 255, p[2] / 255];
    }
    function uploadColors() {
      var t = api.theme();
      gl.uniform3fv(uC1, hex3(t.colors[0]));
      gl.uniform3fv(uC2, hex3(t.colors[1]));
      gl.uniform3fv(uC3, hex3(t.colors[2]));
      gl.uniform3fv(uAcc, hex3(t.accent));
      gl.uniform1f(uMode, modeVal);
    }
    function resize() {
      var r = layer.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var scale = 0.62 * Math.min(global.devicePixelRatio || 1, 1.25);
      canvas.width = Math.max(2, Math.round(r.width * scale));
      canvas.height = Math.max(2, Math.round(r.height * scale));
      dirty = true;
    }
    function draw(dt) {
      var sp = api.effSpeed();
      if (sp > 0.01) simT += dt * sp;
      var ptr = api.pointer();
      var tx = 0, ty = 0, ton = 0;
      if (ptr.active) {
        var r = layer.getBoundingClientRect();
        var hh = r.height || 1;
        tx = (ptr.x - r.width / 2) / hh;
        ty = 0.5 - ptr.y / hh;
        ton = 1;
      }
      var ease = Math.min(1, dt * 8);
      mX += (tx - mX) * ease;
      mY += (ty - mY) * ease;
      mOn += (ton - mOn) * Math.min(1, dt * 5);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, simT);
      gl.uniform2f(uMouse, mX, mY);
      gl.uniform1f(uMouseOn, mOn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function loop(t) {
      raf = requestAnimationFrame(loop);
      if (document.hidden) { lastT = t; return; }
      if (t - lastDraw < 33) return;
      lastT = t; lastDraw = t;
      var moving = api.effSpeed() > 0.01 || api.pointer().active || mOn > 0.01;
      if (!moving && !dirty) return;
      dirty = false;
      var dt = Math.min(0.08, (t - lastT) / 1000 || 0.016);
      draw(dt);
    }
    function onResize() { resize(); }
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (ro) ro.observe(layer); else global.addEventListener('resize', onResize);
    resize();
    uploadColors();
    draw(0.016);
    raf = requestAnimationFrame(loop);
    return {
      update: function () { uploadColors(); dirty = true; },
      destroy: function () {
        cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        global.removeEventListener('resize', onResize);
        var lose = gl.getExtension('WEBGL_lose_context');
        if (lose) { try { lose.loseContext(); } catch (e) {} }
        canvas.remove();
      }
    };
  }

  function rainEngine(layer, api) {
    var canvas = document.createElement('canvas');
    canvas.className = 'ags-canvas';
    layer.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var w = 1, h = 1, drops = [], raf = 0, lastDraw = 0, lastT = 0, dirty = true;

    function seed() {
      drops = [];
      for (var i = 0; i < 74; i++) {
        drops.push({
          x: Math.random() * (w + 120) - 60,
          y: Math.random() * h,
          len: 16 + Math.random() * 74,
          speed: 300 + Math.random() * 520,
          a: 0.12 + Math.random() * 0.34,
          lw: 0.6 + Math.random() * 1.1,
          drift: 0.06 + Math.random() * 0.12
        });
      }
    }
    function resize() {
      var r = layer.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var dpr = Math.min(global.devicePixelRatio || 1, 1.5);
      w = r.width; h = r.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!drops.length) seed();
      dirty = true;
    }
    function glow(cx, cy, r, rgb, a) {
      var grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grd.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
      grd.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = grd;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    function draw(dt) {
      var t = api.theme();
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0a1226');
      g.addColorStop(1, '#060a16');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      var R = Math.max(w, h) * 0.62;
      glow(w * 0.18, h * 0.12, R, rgbStr(t.colors[0]), 0.36);
      glow(w * 0.84, h * 0.2, R * 0.9, rgbStr(t.colors[1]), 0.3);
      glow(w * 0.5, h * 0.98, R, rgbStr(t.colors[2]), 0.24);
      var ptr = api.pointer();
      if (ptr.active) glow(ptr.x, ptr.y, 240, rgbStr(t.accent), 0.4);

      var sp = api.effSpeed();
      ctx.lineCap = 'round';
      for (var i = 0; i < drops.length; i++) {
        var d = drops[i];
        if (sp > 0.01) {
          d.y += d.speed * sp * dt;
          d.x += d.drift * d.speed * sp * dt * 0.32;
          if (d.y - d.len > h) {
            d.y = -d.len - Math.random() * 40;
            d.x = Math.random() * (w + 120) - 60;
          }
        }
        ctx.strokeStyle = 'rgba(190,215,255,' + d.a.toFixed(3) + ')';
        ctx.lineWidth = d.lw;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.drift * d.len * 0.32, d.y + d.len);
        ctx.stroke();
      }
    }
    function loop(t) {
      raf = requestAnimationFrame(loop);
      if (document.hidden) { lastT = t; return; }
      if (t - lastDraw < 33) return;
      lastT = t; lastDraw = t;
      if (api.effSpeed() <= 0.01 && !dirty && !api.pointer().active) return;
      dirty = false;
      var dt = Math.min(0.08, (t - lastT) / 1000 || 0.016);
      draw(dt);
    }
    function onResize() { resize(); }
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (ro) ro.observe(layer); else global.addEventListener('resize', onResize);
    resize();
    draw(0.016);
    raf = requestAnimationFrame(loop);
    return {
      update: function () { dirty = true; },
      destroy: function () {
        cancelAnimationFrame(raf);
        if (ro) ro.disconnect();
        global.removeEventListener('resize', onResize);
        canvas.remove();
      }
    };
  }

  function mediaEngine(layer, api) {
    var wrap = document.createElement('div');
    wrap.className = 'ags-media';
    layer.appendChild(wrap);
    var mediaEl = null;
    var lastUrl = null;

    function build() {
      wrap.innerHTML = '';
      mediaEl = null;
      var m = api.theme().media || {};
      if (m.url) {
        lastUrl = m.url;
        if (m.type === 'video') {
          mediaEl = document.createElement('video');
          mediaEl.muted = true;
          mediaEl.defaultMuted = true;
          mediaEl.loop = true;
          mediaEl.autoplay = true;
          mediaEl.playsInline = true;
          mediaEl.setAttribute('muted', '');
          mediaEl.setAttribute('playsinline', '');
          mediaEl.setAttribute('loop', '');
          mediaEl.src = m.url;
        } else {
          mediaEl = document.createElement('img');
          mediaEl.alt = '';
          mediaEl.src = m.url;
        }
      } else {
        mediaEl = document.createElement('div');
        mediaEl.className = 'ags-media-ph';
      }
      wrap.appendChild(mediaEl);
    }
    build();
    return {
      update: function () {
        var t = api.theme();
        wrap.style.setProperty('--c1', t.colors[0]);
        wrap.style.setProperty('--c2', t.colors[1]);
        wrap.style.setProperty('--c3', t.colors[2]);
        wrap.style.setProperty('--c4', t.accent);
        var m = t.media || {};
        if ((m.url || null) !== (lastUrl || null) && (m.url || !mediaEl || mediaEl.className !== 'ags-media-ph') && !(m.url && mediaEl && mediaEl.src === m.url)) {
          build();
        }
        if (mediaEl && mediaEl.tagName === 'VIDEO') {
          var sp = api.effSpeed();
          if (sp <= 0.01) {
            try { mediaEl.pause(); } catch (e) {}
          } else {
            try { mediaEl.playbackRate = Math.min(2, Math.max(0.25, sp)); } catch (e) {}
            var pr = mediaEl.play();
            if (pr && typeof pr.catch === 'function') pr.catch(function () {});
          }
        }
      },
      destroy: function () { wrap.remove(); }
    };
  }

  /* ---------------- host ---------------- */

  function mount(layer, initialTheme) {
    ensureStyle();
    var theme = JSON.parse(JSON.stringify(DEFAULTS));
    if (initialTheme) {
      for (var k in initialTheme) {
        if (!Object.prototype.hasOwnProperty.call(initialTheme, k)) continue;
        if (k === 'media' && initialTheme.media) theme.media = { url: initialTheme.media.url || null, type: initialTheme.media.type || 'image' };
        else theme[k] = initialTheme[k];
      }
    }
    if (!theme.colors || theme.colors.length < 3) theme.colors = DEFAULTS.colors.slice();
    var pointer = { x: -1e4, y: -1e4, active: false };
    var engine = null;
    var alive = true;

    function effSpeed() { return (reduceMotion || theme.speed <= 0.01) ? 0 : theme.speed; }
    var api = {
      theme: function () { return theme; },
      effSpeed: effSpeed,
      pointer: function () { return pointer; }
    };
    function makeEngine() {
      var name = theme.engine || 'shader';
      var variant = theme.variant || '';
      if (!alive) return null;
      if (name === 'gradient') return gradientEngine(layer, api);
      if (name === 'particles') return particlesEngine(layer, api, variant || 'bokeh');
      if (name === 'shader') return shaderEngine(layer, api, variant || 'aurora');
      if (name === 'rain') return rainEngine(layer, api);
      if (name === 'media') return mediaEngine(layer, api);
      return gradientEngine(layer, api);
    }
    function remount() {
      if (engine) { try { engine.destroy(); } catch (e) {} engine = null; }
      layer.innerHTML = '';
      engine = makeEngine();
      if (engine) engine.update();
    }
    remount();

    return {
      apply: function (patch) {
        if (!patch || typeof patch !== 'object') return;
        var prevEngine = theme.engine, prevVariant = theme.variant;
        for (var k in patch) {
          if (!Object.prototype.hasOwnProperty.call(patch, k)) continue;
          if (k === 'media') {
            theme.media = { url: (patch.media && patch.media.url) || null, type: (patch.media && patch.media.type) || 'image' };
          } else if (k !== 'blur' && k !== 'dim' && k !== 'glass') {
            theme[k] = patch[k];
          }
        }
        if (!theme.colors || theme.colors.length < 3) theme.colors = DEFAULTS.colors.slice();
        var needRemount = theme.engine !== prevEngine || ((theme.engine === 'particles' || theme.engine === 'shader') && theme.variant !== prevVariant);
        if (needRemount) remount();
        else if (engine) engine.update();
      },
      pointerMove: function (x, y) {
        pointer.x = x; pointer.y = y; pointer.active = true;
      },
      pointerLeave: function () { pointer.active = false; },
      destroy: function () {
        alive = false;
        if (engine) { try { engine.destroy(); } catch (e) {} engine = null; }
        layer.innerHTML = '';
      }
    };
  }

  function ripple(container, x, y, accent) {
    if (reduceMotion) return;
    var r = document.createElement('div');
    r.className = 'ags-ripple';
    var size = 14;
    r.style.left = (x - size / 2) + 'px';
    r.style.top = (y - size / 2) + 'px';
    r.style.width = size + 'px';
    r.style.height = size + 'px';
    r.style.borderColor = (accent || '#ffffff');
    container.appendChild(r);
    var done = false;
    function remove() { if (done) return; done = true; r.remove(); }
    if (r.animate) {
      var anim = r.animate(
        [{ transform: 'scale(1)', opacity: .85 }, { transform: 'scale(18)', opacity: 0 }],
        { duration: 950, easing: 'cubic-bezier(.2,.7,.3,1)' }
      );
      anim.onfinish = remove;
      setTimeout(remove, 1400);
    } else {
      setTimeout(remove, 80);
    }
  }

  global.AuroraEngines = { mount: mount, ripple: ripple, rgbStr: rgbStr };
})(typeof window !== 'undefined' ? window : this);
