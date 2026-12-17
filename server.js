/* Aurora Shell — local controller for injecting DIY wallpapers into the Codex desktop app. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');

const APP_DIR = __dirname;
const RUNTIME_SRC_DIR = path.join(APP_DIR, 'runtime');
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const WEB_PORT = Number(process.env.AURORA_PORT || 17890);
const CDP_PORT = Number(process.env.AURORA_CDP_PORT || 9334);
const WINAPPS = 'C:\\Program Files\\WindowsApps';
const DATA_DIR = path.join(process.env.LOCALAPPDATA || os.homedir(), 'AuroraShell');
const CODEX_RUNTIME_DIR = path.join(DATA_DIR, 'runtime', 'codex');
const THEME_FILE = path.join(DATA_DIR, 'theme.json');
const LIBRARY_FILE = path.join(DATA_DIR, 'library.json');
const AUTOSTART_FILE = path.join(DATA_DIR, 'autostart.json');
const STARTUP_DIR = path.join(process.env.APPDATA || os.homedir(), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const STARTUP_VBS = path.join(STARTUP_DIR, 'AuroraShellAuto.vbs');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const MEDIA_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/x-m4v', '.ogv': 'video/ogg' };
const MEDIA_MAX_BYTES = 500 * 1024 * 1024;

const ENGINES_JS = fs.readFileSync(path.join(RUNTIME_SRC_DIR, 'engines.js'), 'utf8');
const CORE_JS = fs.readFileSync(path.join(RUNTIME_SRC_DIR, 'inject-core.js'), 'utf8');

const DEFAULT_THEME = {
  presetId: 'aurora-shader',
  palette: 0,
  engine: 'shader',
  variant: 'aurora',
  colors: ['#2563eb', '#7c3aed', '#14b8a6'],
  accent: '#7cc4ff',
  speed: 1,
  blur: 10,
  dim: 0.22,
  glass: 0.38,
  autoDim: true,
  dock: true,
  media: { url: null, type: 'image' }
};

let theme = loadTheme();
let pages = new Map(); // targetId -> entry
let launchedPid = 0;
let cdpReachable = false;
let launchState = { busy: false, message: '', error: '' };
let polling = false;

/* ---------------- helpers ---------------- */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function loadTheme() {
  try {
    const raw = JSON.parse(fs.readFileSync(THEME_FILE, 'utf8'));
    const t = Object.assign({}, DEFAULT_THEME, raw);
    if (!t.colors || t.colors.length < 3) t.colors = DEFAULT_THEME.colors.slice();
    if (raw.media && raw.media.id) t.media = { id: String(raw.media.id), type: raw.media.type === 'video' ? 'video' : 'image', name: String(raw.media.name || '') };
    else t.media = { url: (raw.media && raw.media.url) || null, type: (raw.media && raw.media.type) || 'image' };
    return t;
  } catch (e) {
    return JSON.parse(JSON.stringify(DEFAULT_THEME));
  }
}
function saveTheme() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const toSave = Object.assign({}, theme);
    if (toSave.media && toSave.media.url && toSave.media.url.length > 3 * 1024 * 1024) {
      toSave.media = { url: null, type: toSave.media.type || 'image' };
    }
    fs.writeFileSync(THEME_FILE, JSON.stringify(toSave, null, 2), 'utf8');
  } catch (e) { /* ignore */ }
}
function sanitizeTheme(t, base) {
  const out = Object.assign({}, base || theme);
  if (!t || typeof t !== 'object') return out;
  const keys = ['presetId', 'palette', 'engine', 'variant', 'colors', 'accent', 'speed', 'blur', 'dim', 'glass'];
  for (const k of keys) if (t[k] !== undefined) out[k] = t[k];
  if (!Array.isArray(out.colors) || out.colors.length < 3) out.colors = DEFAULT_THEME.colors.slice();
  out.speed = Math.max(0, Math.min(2, Number(out.speed) || 0));
  out.blur = Math.max(0, Math.min(40, Number(out.blur) || 0));
  out.dim = Math.max(0, Math.min(0.8, Number(out.dim) || 0));
  out.glass = Math.max(0.05, Math.min(1, Number(out.glass) || 0.38));
  if (t.autoDim !== undefined) out.autoDim = !!t.autoDim;
  if (t.dock !== undefined) out.dock = !!t.dock;
  if (t.media && typeof t.media === 'object') {
    if (t.media.id) out.media = { id: String(t.media.id), type: t.media.type === 'video' ? 'video' : 'image', name: String(t.media.name || '') };
    else out.media = { url: t.media.url || null, type: t.media.type === 'video' ? 'video' : 'image' };
  }
  return out;
}

/* ---------------- theme library (saved profiles) ---------------- */
function loadLibrary() {
  try {
    const j = JSON.parse(fs.readFileSync(LIBRARY_FILE, 'utf8'));
    if (Array.isArray(j)) return j;
    if (j && Array.isArray(j.items)) return j.items;
    return [];
  } catch (e) { return []; }
}
function saveLibrary(items) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(LIBRARY_FILE, JSON.stringify({ version: 1, items }, null, 2), 'utf8');
  } catch (e) { /* ignore */ }
  return items;
}
function snapshotTheme(src) {
  const base = JSON.parse(JSON.stringify(DEFAULT_THEME));
  const out = sanitizeTheme(src, base);
  // Local media ids are fine to keep; data URLs larger than 2 MB are dropped.
  if (out.media && out.media.url && out.media.url.length > 2 * 1024 * 1024) out.media = { url: null, type: out.media.type || 'image' };
  return out;
}
function newItemId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ---------------- autostart (Startup folder daemon) ---------------- */
function loadAutostart() {
  try {
    const j = JSON.parse(fs.readFileSync(AUTOSTART_FILE, 'utf8'));
    return { enabled: !!j.enabled && fs.existsSync(STARTUP_VBS) };
  } catch (e) { return { enabled: false }; }
}
function buildAutostartVbs() {
  const base = APP_DIR.replace(/"/g, '""');
  return [
    "' Aurora Shell background launcher (auto-start).",
    'Option Explicit',
    'Dim sh, fso, base, nodeExe',
    'Set sh = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'base = "' + base + '"',
    'nodeExe = base & "\\node\\node.exe"',
    'If Not fso.FileExists(nodeExe) Then nodeExe = "node"',
    'sh.Run "cmd /c cd /d """ & base & """ && """ & nodeExe & """ server.js", 0, False'
  ].join('\r\n') + '\r\n';
}
function setAutostart(enabled) {
  const on = !!enabled;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(AUTOSTART_FILE, JSON.stringify({ enabled: on }, null, 2), 'utf8');
  } catch (e) {}
  try {
    if (on) {
      fs.mkdirSync(STARTUP_DIR, { recursive: true });
      fs.writeFileSync(STARTUP_VBS, buildAutostartVbs(), 'utf8');
    } else if (fs.existsSync(STARTUP_VBS)) {
      fs.unlinkSync(STARTUP_VBS);
    }
  } catch (e) {}
  return loadAutostart();
}
function findMediaPath(id) {
  if (!/^[a-z0-9]+$/i.test(String(id || ''))) return null;
  try {
    const names = fs.readdirSync(MEDIA_DIR);
    const hit = names.find(n => n.startsWith(id + '.') && !n.endsWith('.part'));
    return hit ? path.join(MEDIA_DIR, hit) : null;
  } catch (e) { return null; }
}
function mimeForFile(p) { return MEDIA_TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream'; }
function themeForPage() {
  return {
    presetId: theme.presetId !== undefined ? theme.presetId : null,
    palette: (typeof theme.palette === 'number') ? theme.palette : 0,
    engine: theme.engine,
    variant: theme.variant || '',
    colors: theme.colors,
    accent: theme.accent,
    speed: theme.speed,
    blur: theme.blur,
    dim: theme.dim,
    glass: theme.glass,
    autoDim: theme.autoDim !== false,
    dock: theme.dock !== false,
    media: { url: (theme.media && theme.media.url) || null, type: (theme.media && theme.media.type) || 'image' }
  };
}

function findInstalled() {
  try {
    const ps = spawnSync('powershell.exe', ['-NoProfile', '-Command',
      "Get-AppxPackage -Name OpenAI.Codex | ForEach-Object { $_.InstallLocation + '|' + $_.Version }"
    ], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
    const lines = (ps.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const cands = [];
    for (const line of lines) {
      const parts = line.split('|');
      const loc = parts[0], ver = parts[1] || '';
      if (!loc) continue;
      const appDir = path.join(loc, 'app');
      if (fs.existsSync(path.join(appDir, 'ChatGPT.exe'))) {
        cands.push({ version: ver, pkg: path.basename(loc), appDir });
      }
    }
    cands.sort((a, b) => String(a.version).localeCompare(String(b.version), undefined, { numeric: true }));
    return cands[cands.length - 1] || null;
  } catch (e) { return null; }
}
function runtimeVersion() {
  try { return fs.readFileSync(path.join(CODEX_RUNTIME_DIR, '.version'), 'utf8').trim(); } catch (e) { return ''; }
}
function resolveProfile() {
  const cand = path.join(process.env.APPDATA || os.homedir(), 'Codex', 'web', 'Codex');
  if (fs.existsSync(path.join(cand, 'Local State')) || fs.existsSync(cand)) return cand;
  const alt = path.join(process.env.APPDATA || os.homedir(), 'Codex');
  return alt;
}
function findCodexProcs() {
  try {
    const ps = spawnSync('powershell.exe', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='ChatGPT.exe'\" | Where-Object { $_.ExecutablePath -match 'OpenAI\\.Codex|AuroraShell' } | ForEach-Object { $_.ProcessId }"
    ], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
    return (ps.stdout || '').split(/\s+/).map(s => parseInt(s, 10)).filter(n => n && n !== process.pid);
  } catch (e) { return []; }
}
function killCodexProcesses(matchRegex) {
  try {
    spawnSync('powershell.exe', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='ChatGPT.exe' OR Name='codex.exe'\" | Where-Object { $_.ExecutablePath -match '" + matchRegex + "' } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } catch {} }"
    ], { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  } catch (e) {}
}

function fetchJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('timeout')); } }, timeoutMs || 1500);
    fetch(url).then(r => r.json()).then(j => { if (!done) { done = true; clearTimeout(timer); resolve(j); } })
      .catch(e => { if (!done) { done = true; clearTimeout(timer); reject(e); } });
  });
}
async function listTargets() {
  return fetchJson(`http://127.0.0.1:${CDP_PORT}/json/list`, 1200);
}

/* ---------------- CDP ---------------- */
function buildInjectSource() {
  return 'window.__AURORA_THEME__ = ' + JSON.stringify(themeForPage()) + ';\n' + ENGINES_JS + '\n' + CORE_JS + '\n';
}
function cdpSend(entry, method, params) {
  return new Promise((resolve, reject) => {
    if (!entry.ws || entry.ws.readyState !== 1) return reject(new Error('ws not open'));
    const id = ++entry.seq;
    const timer = setTimeout(() => { entry.cmds.delete(id); reject(new Error('cdp timeout')); }, 8000);
    entry.cmds.set(id, { resolve, reject, timer });
    try { entry.ws.send(JSON.stringify({ id, method, params: params || {} })); }
    catch (e) { entry.cmds.delete(id); clearTimeout(timer); reject(e); }
  });
}
function connectTarget(target) {
  const entry = { id: target.id, url: target.url, title: target.title, ws: null, injected: false, cmds: new Map(), seq: 0 };
  pages.set(target.id, entry);
  let ws;
  try { ws = new WebSocket(target.webSocketDebuggerUrl); }
  catch (e) { pages.delete(target.id); return; }
  entry.ws = ws;
  ws.addEventListener('message', ev => {
    let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
    if (msg.id && entry.cmds.has(msg.id)) {
      const c = entry.cmds.get(msg.id);
      entry.cmds.delete(msg.id);
      clearTimeout(c.timer);
      if (msg.error) c.reject(new Error(msg.error.message || 'cdp error'));
      else c.resolve(msg.result);
    } else if (msg.method === 'Page.loadEventFired') {
      // A navigation/reload drops bindings installed on the previous document,
      // so re-install the report binding in the fresh page context.
      cdpSend(entry, 'Runtime.addBinding', { name: '__auroraShellReport' }).catch(() => {});
      setTimeout(() => {
        if (entry.injected && pages.get(entry.id) === entry) {
          entry.mediaKey = '';
          sendMediaTo(entry).catch(() => {});
        }
      }, 900);
    } else if (msg.method === 'Runtime.bindingCalled') {
      if (msg.params && msg.params.name === '__auroraShellReport') {
        handlePageReport(msg.params.payload).catch(() => {});
      }
    }
  });
  ws.addEventListener('open', async () => {
    try {
      await cdpSend(entry, 'Page.enable');
      // Two-way channel: the injected dock reports theme changes back to this server.
      try { await cdpSend(entry, 'Runtime.addBinding', { name: '__auroraShellReport' }); } catch (e) {}
      const src = buildInjectSource();
      await cdpSend(entry, 'Page.addScriptToEvaluateOnNewDocument', { source: src });
      await cdpSend(entry, 'Runtime.evaluate', { expression: src, returnByValue: true });
      entry.injected = true;
      if (theme.media && theme.media.id) sendMediaTo(entry).catch(() => {});
    } catch (e) {
      console.error('[aurora] inject failed for', target.url, e.message);
    }
  });
  ws.addEventListener('close', () => {
    for (const c of entry.cmds.values()) clearTimeout(c.timer);
    entry.cmds.clear();
    if (pages.get(entry.id) === entry) pages.delete(entry.id);
  });
  ws.addEventListener('error', () => {});
}
function validTarget(t) {
  if (!t || t.type !== 'page') return false;
  if (!t.url || String(t.url).indexOf('app://') !== 0) return false;
  if (String(t.url).indexOf('avatar-overlay') !== -1) return false;
  return true;
}
async function syncNow() {
  let list;
  try { list = await listTargets(); }
  catch (e) {
    cdpReachable = false;
    return;
  }
  cdpReachable = true;
  for (const t of list) {
    if (!validTarget(t)) continue;
    const cur = pages.get(t.id);
    if (cur && cur.ws && cur.ws.readyState === 1) continue;
    if (cur) { continue; } // connection in progress or stale; ws close handler will clean up
    connectTarget(t);
  }
}
function startPolling() {
  if (polling) return;
  polling = true;
  setInterval(() => {
    if (launchState.busy) return;
    syncNow();
  }, 2500);
}

/* Receive an {type:'apply', patch} message from the in-app Aurora dock. */
async function handlePageReport(payloadRaw) {
  let msg;
  try { msg = JSON.parse(String(payloadRaw || '{}')); } catch (e) { return; }
  if (!msg || msg.type !== 'apply' || !msg.patch || typeof msg.patch !== 'object') return;
  theme = sanitizeTheme(msg.patch);
  saveTheme();
  await pushTheme();
}

function mediaKeyForTheme() {
  const m = theme.media || {};
  return m.id ? (m.id + '|' + (m.type || 'image')) : '';
}
async function pushTheme() {
  const mediaKey = mediaKeyForTheme();
  const idBased = !!mediaKey;
  const pageTheme = themeForPage();
  if (idBased) delete pageTheme.media;
  const expr = 'window.__auroraShell && window.__auroraShell.apply(' + JSON.stringify(pageTheme) + ')';
  const jobs = [];
  for (const entry of pages.values()) {
    if (!entry.ws || entry.ws.readyState !== 1 || !entry.injected) continue;
    jobs.push((async () => {
      try {
        await cdpSend(entry, 'Runtime.evaluate', { expression: expr, returnByValue: true });
        if (idBased && entry.mediaKey !== mediaKey) await sendMediaTo(entry);
      } catch (e) {}
    })());
  }
  await Promise.all(jobs);
}

/* Push a stored media file into the page as a Blob URL in 3 MB chunks.
   (The Codex page CSP blocks http://127.0.0.1, so the file can't be loaded via localhost.) */
async function sendMediaTo(entry) {
  if (!entry.ws || entry.ws.readyState !== 1) return;
  const m = theme.media || {};
  if (!m.id) return;
  const p = findMediaPath(m.id);
  if (!p) return;
  const mime = mimeForFile(p);
  await cdpSend(entry, 'Runtime.evaluate', { expression: 'window.__auroraShell && window.__auroraShell.beginMedia(' + JSON.stringify(m.type || 'image') + ',' + JSON.stringify(m.name || '') + ',' + JSON.stringify(mime) + ')' });
  const fd = fs.openSync(p, 'r');
  try {
    const CH = 3 * 1024 * 1024;
    const buf = Buffer.alloc(CH);
    let n;
    while ((n = fs.readSync(fd, buf, 0, CH, null)) > 0) {
      const b64 = buf.slice(0, n).toString('base64');
      await cdpSend(entry, 'Runtime.evaluate', { expression: 'window.__auroraShell && window.__auroraShell.mediaChunk("' + b64 + '")' });
    }
  } finally {
    fs.closeSync(fd);
  }
  await cdpSend(entry, 'Runtime.evaluate', { expression: 'window.__auroraShell && window.__auroraShell.endMedia()' });
  entry.mediaKey = mediaKeyForTheme();
}

/* ---------------- launch / stop ---------------- */
function copyRuntime(src, dst) {
  return new Promise((resolve, reject) => {
    try { if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true }); } catch (e) {}
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const p = spawn('robocopy', [src, dst, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:1', '/W:1'], { windowsHide: true });
    p.on('exit', code => { if (code >= 0 && code < 8) resolve(); else reject(new Error('robocopy 复制失败（exit ' + code + '）')); });
    p.on('error', reject);
  });
}

async function launchCodex(force) {
  if (launchState.busy) return { ok: false, error: launchState.message || '正在准备中', status: await status() };
  launchState.busy = true;
  launchState.error = '';
  try {
    const inst = findInstalled();
    if (!inst) throw new Error('未找到已安装的 Codex 桌面版（OpenAI.Codex MSIX 包）');
    // already listening? just attach
    try {
      const list = await listTargets();
      if (list.some(validTarget)) {
        await syncNow();
        return { ok: true, status: await status(), note: 'connected' };
      }
    } catch (e) {}

    const exe = path.join(CODEX_RUNTIME_DIR, 'ChatGPT.exe');
    const needCopy = !fs.existsSync(exe) || runtimeVersion() !== inst.version;
    if (needCopy) {
      launchState.message = '首次需要复制 Codex 运行时（约 1.8 GB），大约 15–40 秒…';
      await copyRuntime(inst.appDir, CODEX_RUNTIME_DIR);
      fs.writeFileSync(path.join(CODEX_RUNTIME_DIR, '.version'), inst.version, 'utf8');
    }
    const others = findCodexProcs().filter(pid => pid !== launchedPid);
    if (others.length && !force) {
      return { ok: false, code: 'running', error: '检测到 Codex 正在运行。关闭它之后才能以注入模式启动，或用“关闭并注入”自动处理。', pids: others };
    }
    if (others.length) {
      launchState.message = '正在关闭正在运行的 Codex…';
      killCodexProcesses('OpenAI\\.Codex|AuroraShell');
      await sleep(1800);
    }
    launchState.message = '正在启动 Codex（注入模式）…';
    const profile = resolveProfile();
    try { fs.mkdirSync(profile, { recursive: true }); } catch (e) {}
    const child = spawn(exe, [`--remote-debugging-port=${CDP_PORT}`], {
      env: Object.assign({}, process.env, { CODEX_ELECTRON_USER_DATA_PATH: profile }),
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();
    launchedPid = child.pid;
    let ready = false;
    for (let i = 0; i < 45; i++) {
      await sleep(700);
      try {
        const list = await listTargets();
        if (list.some(validTarget)) { ready = true; break; }
      } catch (e) {}
    }
    if (!ready) throw new Error('Codex 已启动但未监听调试端口（可能被安全策略拦截）。');
    await sleep(900);
    await syncNow();
    await sleep(1200);
    await syncNow();
    return { ok: true, status: await status() };
  } catch (e) {
    launchState.error = e.message;
    return { ok: false, error: e.message, status: await status() };
  } finally {
    launchState.busy = false;
    launchState.message = '';
  }
}

async function stopCodex() {
  for (const entry of pages.values()) {
    try { entry.ws.close(); } catch (e) {}
  }
  pages.clear();
  try {
    const list = await listTargets();
    if (list.length) {
      killCodexProcesses('AuroraShell');
      await sleep(600);
    }
  } catch (e) {}
  if (launchedPid) {
    try { spawnSync('taskkill', ['/PID', String(launchedPid), '/T', '/F'], { windowsHide: true, timeout: 5000 }); } catch (e) {}
    launchedPid = 0;
  }
  cdpReachable = false;
  return await status();
}

async function reloadInjection() {
  for (const entry of pages.values()) { try { entry.ws.close(); } catch (e) {} }
  pages.clear();
  await sleep(500);
  await syncNow();
  await sleep(800);
  const jobs = [];
  for (const entry of pages.values()) {
    if (entry.ws && entry.ws.readyState === 1 && entry.injected) {
      jobs.push(cdpSend(entry, 'Page.reload', { ignoreCache: false }).catch(() => {}));
    }
  }
  await Promise.all(jobs);
  await sleep(2600);
  await syncNow();
  return await status();
}

async function status() {
  if (!launchState.busy) {
    try { await listTargets(); cdpReachable = true; } catch (e) { cdpReachable = false; }
  }
  const inst = findInstalled();
  const pageList = [];
  for (const entry of pages.values()) {
    pageList.push({ id: entry.id, url: entry.url, title: entry.title, injected: !!entry.injected });
  }
  return {
    ok: true,
    installed: inst ? { version: inst.version, pkg: inst.pkg } : null,
    runtime: {
      dir: CODEX_RUNTIME_DIR,
      ready: fs.existsSync(path.join(CODEX_RUNTIME_DIR, 'ChatGPT.exe')),
      version: runtimeVersion()
    },
    profile: resolveProfile(),
    cdp: { port: CDP_PORT, reachable: cdpReachable, pages: pageList, injected: pageList.filter(p => p.injected).length },
    launchedPid: launchedPid || 0,
    busy: launchState.busy,
    message: launchState.message,
    error: launchState.error,
    autostart: loadAutostart(),
    libraryCount: loadLibrary().length,
    theme
  };
}

/* ---------------- HTTP server ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const p = u.pathname;
  try {
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'));
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (req.method === 'GET' && p === '/engines.js') {
      const js = fs.readFileSync(path.join(RUNTIME_SRC_DIR, 'engines.js'));
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
      res.end(js);
      return;
    }
    if (req.method === 'POST' && p === '/api/media') {
      const type = u.searchParams.get('type') === 'video' ? 'video' : 'image';
      const name = u.searchParams.get('name') || (type === 'video' ? 'video.mp4' : 'image.png');
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
      let ext = path.extname(name).toLowerCase();
      if (!MEDIA_TYPES[ext]) ext = type === 'video' ? '.mp4' : '.png';
      const tmp = path.join(MEDIA_DIR, id + ext + '.part');
      const finalPath = path.join(MEDIA_DIR, id + ext);
      const ws = fs.createWriteStream(tmp);
      let size = 0, failed = false;
      await new Promise(resolve => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        req.on('data', c => {
          size += c.length;
          if (size > MEDIA_MAX_BYTES) { failed = true; try { req.unpipe(ws); } catch (e) {} ws.destroy(); finish(); }
        });
        req.on('aborted', () => { failed = true; finish(); });
        req.on('error', () => { failed = true; finish(); });
        ws.on('error', () => { failed = true; finish(); });
        ws.on('finish', finish);
        req.pipe(ws);
      });
      if (failed) {
        try { fs.unlinkSync(tmp); } catch (e) {}
        return sendJson(res, 413, { ok: false, error: '文件太大或写入失败（上限 500 MB）' });
      }
      try { fs.renameSync(tmp, finalPath); } catch (e) { try { fs.unlinkSync(tmp); } catch (e2) {} return sendJson(res, 500, { ok: false, error: '保存文件失败' }); }
      // keep only the newest media file around
      try {
        for (const n of fs.readdirSync(MEDIA_DIR)) {
          if (n !== path.basename(finalPath)) { try { fs.unlinkSync(path.join(MEDIA_DIR, n)); } catch (e) {} }
        }
      } catch (e) {}
      return sendJson(res, 200, { ok: true, id, type, name, size, ext });
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && p.indexOf('/media/') === 0) {
      const id = decodeURIComponent(p.slice('/media/'.length));
      const file = findMediaPath(id);
      if (!file) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
      const stat = fs.statSync(file);
      const mime = mimeForFile(file);
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': mime, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m && (m[1] || m[2])) {
          let start, end;
          if (m[2] && !m[1]) { end = stat.size - 1; start = Math.max(0, stat.size - parseInt(m[2], 10)); }
          else { start = parseInt(m[1], 10); end = m[2] ? parseInt(m[2], 10) : stat.size - 1; }
          if (isNaN(start) || isNaN(end) || start > end || start >= stat.size) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + stat.size });
            res.end();
            return;
          }
          end = Math.min(end, stat.size - 1);
          res.writeHead(206, { 'Content-Type': mime, 'Content-Range': 'bytes ' + start + '-' + end + '/' + stat.size, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-store' });
          fs.createReadStream(file, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(200, { 'Content-Type': mime, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
      return;
    }
    if (req.method === 'GET' && p === '/api/status') {
      return sendJson(res, 200, await status());
    }
    if (req.method === 'POST' && p === '/api/launch') {
      const raw = await readBody(req, 1 * 1024 * 1024).catch(() => '{}');
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch (e) {}
      const result = await launchCodex(!!body.force);
      return sendJson(res, 200, result);
    }
    if (req.method === 'POST' && p === '/api/stop') {
      return sendJson(res, 200, await stopCodex());
    }
    if (req.method === 'POST' && p === '/api/reload') {
      return sendJson(res, 200, { ok: true, status: await reloadInjection() });
    }
    if (p === '/api/library' && req.method === 'GET') {
      const items = loadLibrary();
      return sendJson(res, 200, { ok: true, items });
    }
    if (p === '/api/library' && req.method === 'POST') {
      const raw = await readBody(req, 10 * 1024 * 1024).catch(() => '{}');
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'bad json' }); }
      const action = body.action;
      let items = loadLibrary();
      if (action === 'save') {
        const name = String(body.name || '').trim().slice(0, 60) || ('主题 ' + new Date().toLocaleString('zh-CN'));
        const item = { id: newItemId(), name, createdAt: new Date().toISOString(), theme: snapshotTheme(theme) };
        items.unshift(item);
        if (items.length > 60) items = items.slice(0, 60);
        saveLibrary(items);
        return sendJson(res, 200, { ok: true, item, items });
      }
      if (action === 'apply') {
        const item = items.find(x => x.id === body.id);
        if (!item) return sendJson(res, 404, { ok: false, error: '主题不存在' });
        theme = snapshotTheme(item.theme);
        saveTheme();
        await pushTheme();
        return sendJson(res, 200, { ok: true, theme, item });
      }
      if (action === 'import') {
        const src = (body.theme && typeof body.theme === 'object') ? body.theme : body;
        if (!src || typeof src !== 'object' || !src.engine) return sendJson(res, 400, { ok: false, error: '不是有效的 Aurora 主题文件' });
        const name = String(body.name || src.name || '').trim().slice(0, 60) || '导入的主题';
        const sanitized = snapshotTheme(src);
        const item = { id: newItemId(), name, createdAt: new Date().toISOString(), theme: sanitized };
        items.unshift(item);
        if (items.length > 60) items = items.slice(0, 60);
        saveLibrary(items);
        theme = sanitized;
        saveTheme();
        await pushTheme();
        return sendJson(res, 200, { ok: true, item, items, theme });
      }
      if (action === 'delete') {
        items = items.filter(x => x.id !== body.id);
        saveLibrary(items);
        return sendJson(res, 200, { ok: true, items });
      }
      return sendJson(res, 400, { ok: false, error: 'unknown action' });
    }
    if (p === '/api/autostart' && req.method === 'POST') {
      const raw = await readBody(req, 64 * 1024).catch(() => '{}');
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch (e) {}
      const autostart = setAutostart(!!body.enabled);
      return sendJson(res, 200, { ok: true, autostart });
    }
    if (req.method === 'POST' && p === '/api/theme') {
      const raw = await readBody(req, 45 * 1024 * 1024);
      let body; try { body = JSON.parse(raw || '{}'); } catch (e) { return sendJson(res, 400, { ok: false, error: 'bad json' }); }
      theme = sanitizeTheme(body);
      saveTheme();
      await pushTheme();
      return sendJson(res, 200, { ok: true, theme });
    }
    if (req.method === 'GET' && p === '/api/health') {
      return sendJson(res, 200, { ok: true, name: 'aurora-shell', port: WEB_PORT });
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  } catch (e) {
    try { sendJson(res, 500, { ok: false, error: e.message }); } catch (err) {}
  }
});

server.on('error', (e) => {
  if (e && e.code === 'EADDRINUSE') {
    console.log('[aurora] port already in use, another instance is running.');
    process.exit(0);
  }
  console.error('[aurora] server error', e);
});

server.listen(WEB_PORT, '127.0.0.1', () => {
  console.log('[aurora] control panel: http://127.0.0.1:' + WEB_PORT + '  (CDP port ' + CDP_PORT + ')');
  startPolling();
  syncNow();
  // Auto-start mode: when launched from the Windows Startup folder, attach to or
  // start Codex in injection mode in the background.
  if (loadAutostart().enabled) {
    setTimeout(() => { launchCodex(false).catch(() => {}); }, 2500);
  }
});
