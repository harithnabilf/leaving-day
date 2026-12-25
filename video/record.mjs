// Records the demo video from the live page.
//   node record.mjs video <url>   -> out/leaving-day.mp4
//   node record.mjs shots <url>   -> out/shot1.png, shot2.png, shot3.png
//   node record.mjs dry           -> tests the ffmpeg step with plain colour frames, no browser
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { narrate, figures } from './narrate.mjs';

const ROOT = import.meta.dirname, OUT = path.join(ROOT, 'out'), FRAMES = path.join(ROOT, process.argv[2] === 'dry' ? 'frames/dry' : 'frames');
const LOCK = path.join(ROOT, '..', '..', '.render.lock');
const EDGE = String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`;
const FPS = 30, STEP = 0.1, SCALE = 4 / 3;      // the page is laid out at 1440 px wide and captured at 1920
const VIEW = { width: 1440, height: 720 };      // 1920x960 in the video; captions get their own 1920x120 strip below
const STRIP = { width: 1440, height: 90 };
const MAX_BYTES = 9.5e6;
// First visible match wins.
const SEL = {
  handle: ['#sign', '#month'],
  total: ['#total'],
  receipt: ['section.receipt'],
  paste: ['#pasteText'],
  ask: ['#askPanel', '#lines .line.due .link'],
  chart: ['#chartBox'],
};

const [mode = 'video', url = 'https://leaving-day.harithnabilf.workers.dev'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);

let locked = false, browser = null;
const release = () => { if (locked) { locked = false; try { fs.rmdirSync(LOCK); } catch {} } };
async function takeLock() {
  for (let i = 0; os.freemem() < 1e9; i++) {
    if (i === 0) log(`free memory ${(os.freemem() / 1e9).toFixed(2)} GB, waiting for 1 GB`);
    if (i > 60) throw new Error('under 1 GB of free memory for 2 minutes');
    await sleep(2000);
  }
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(LOCK); locked = true; log('lock taken'); return; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    if (i === 0) log('another session holds the render lock, waiting');
    if (i > 120) throw new Error('the render lock was held for 4 minutes');
    await sleep(2000);
  }
}
async function stop(code) { try { await browser?.close(); } catch {} release(); process.exit(code); }
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));
process.on('exit', release);

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || r.error));
}

// ---------- timeline: which page state and which caption is on screen at each moment ----------
function plan(tl) {
  const pages = [], captions = [];
  const st = { sample: null, month: 0, notice: false, focus: 'none', pair: 0, panel: 0, card: 0 };
  for (const sc of tl.scenes) {
    const chars = sc.lines.reduce((a, l) => a + l.say.length, 0);
    let c = 0;
    const lineAt = sc.lines.map(l => { const f = (c / chars) * sc.speech; c += l.say.length; return f; });
    const when = v => typeof v === 'string' && v.startsWith('line') ? lineAt[+v.slice(4) - 1] : v * sc.speech;
    sc.lines.forEach((l, i) => captions.push({ t: i ? sc.start + lineAt[i] : sc.start, text: l.caption }));
    const steps = sc.steps.map(s => ({ ...s, t: when(s.at), end: s.until && when(s.until) }));
    for (let t = 0; t < sc.length - 1e-6; t += STEP) {
      for (const s of steps) {
        if (s.t > t + 1e-6) continue;
        for (const k of ['sample', 'notice', 'focus', 'panel', 'card']) if (s[k] !== undefined && !s['done_' + k]) { st[k] = s[k]; s['done_' + k] = true; if (k === 'focus') st.pair = 0; }
        if (s.month !== undefined && !s.done_month) { st.month = +s.month; s.done_month = true; }
        if (s.pairs && !s.done_pairs) {
          const n = +s.pairs, p = (t - s.t) / (s.end - s.t);
          st.focus = 'pair'; st.pair = Math.min(n, 1 + Math.floor(p * n));
          if (p >= 1) s.done_pairs = true;
        }
        if (s.sweep && !s.done_sweep) {
          const pts = s.sweep.map(Number), legs = pts.slice(1).map((p, i) => Math.abs(p - pts[i])), sum = legs.reduce((a, b) => a + b, 0) || 1;
          const p = Math.min(1, (t - s.t) / (s.end - s.t));
          let left = p * sum, m = pts.at(-1);
          for (let i = 0; i < legs.length; i++) { if (left <= legs[i]) { m = pts[i] + Math.sign(pts[i + 1] - pts[i]) * left; break; } left -= legs[i]; }
          st.month = Math.round(m);
          if (p >= 1) s.done_sweep = true;
        }
      }
      pages.push({ t: sc.start + t, state: { ...st } });
    }
  }
  const squash = (list, key) => list.filter((x, i) => i === 0 || key(x) !== key(list[i - 1]));
  const P = squash(pages, x => JSON.stringify(x.state)), C = squash(captions, x => x.text);
  for (const L of [P, C]) L.forEach((x, i) => { x.dur = (L[i + 1]?.t ?? tl.total) - x.t; });
  return { P, C };
}

const slash = p => p.replaceAll('\\', '/');
function concat(list, name) {
  const f = path.join(FRAMES, name);
  fs.writeFileSync(f, 'ffconcat version 1.0\n' + list.map(x => `file '${slash(x.file)}'\nduration ${x.dur.toFixed(4)}`).join('\n') + `\nfile '${slash(list.at(-1).file)}'\n`);
  return f;
}
function encode(tl, P, C, out) {
  const n = tl.scenes.length;
  const audio = tl.scenes.map((s, i) => `[${i + 2}:a]aresample=48000,adelay=${Math.round(s.start * 1000 + 60)}:all=1[a${i}]`).join(';');
  const fc = `[0:v]fps=${FPS},scale=1920:960:in_range=pc:out_range=tv,setsar=1,format=yuv420p[p];[1:v]fps=${FPS},scale=1920:120:in_range=pc:out_range=tv,setsar=1,format=yuv420p[c];[p][c]vstack=inputs=2,format=yuv420p[v];`
    + `${audio};${tl.scenes.map((_, i) => `[a${i}]`).join('')}amix=inputs=${n}:normalize=0,apad[a]`;
  ffmpeg(['-f', 'concat', '-safe', '0', '-i', concat(P, 'pages.txt'), '-f', 'concat', '-safe', '0', '-i', concat(C, 'captions.txt'),
    ...tl.scenes.flatMap(s => ['-i', s.mp3]), '-filter_complex', fc, '-map', '[v]', '-map', '[a]', '-t', tl.total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-maxrate', '900k', '-bufsize', '1800k', '-r', String(FPS), '-threads', '4',
    '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart', out]);
  const probe = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,pix_fmt,r_frame_rate:format=duration,size', '-of', 'json', out], { encoding: 'utf8' }).stdout);
  log('wrote', out, `${(probe.format.size / 1e6).toFixed(2)} MB, ${(+probe.format.duration).toFixed(1)} s`, JSON.stringify(probe.streams));
  if (+probe.format.size > MAX_BYTES) throw new Error('the video is over 9.5 MB');
}

// ---------- browser ----------
async function open(view, scale) {
  const { default: puppeteer } = await import('puppeteer-core');
  browser = await puppeteer.launch({ executablePath: EDGE, headless: true, defaultViewport: { ...view, deviceScaleFactor: scale },
    args: ['--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-extensions', '--force-color-profile=srgb'] });
  const page = (await browser.pages())[0];
  page.on('pageerror', e => log('PAGE ERROR', e.message));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }]);
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => window.LD?.setMonth && window.LD?.loadSample && window.LD?.state, { timeout: 20000 });
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important;scroll-behavior:auto!important}' });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  return page;
}
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));

// Runs in the page: puts the ring, the AI panel and the end card on top, without touching the page itself.
function overlay(SEL, state) {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden'; };
  const all = k => (SEL[k] ?? []).flatMap(s => [...document.querySelectorAll(s)]).filter(vis);
  const find = k => all(k)[0];
  let o = document.getElementById('ldv');
  if (!o) {
    o = document.createElement('div'); o.id = 'ldv';
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;font-family:Overpass,Arial,sans-serif';
    document.body.append(o);
  }
  o.innerHTML = '';
  const focus = state.focus;
  const ring = (r, radius = 14, pad = 8) => {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px;box-sizing:border-box;`
      + `border:4px solid #E0A100;border-radius:${radius}px;box-shadow:0 0 0 2px #fff`;
    o.append(d);
  };
  let missing = null;
  if (focus === 'receipt' || focus === 'pair') find('receipt')?.scrollIntoView({ block: 'center' });
  else if (focus !== 'ask') scrollTo(0, 0);
  if (focus === 'pair') {
    const row = document.querySelectorAll('#lines .line.due')[state.pair - 1];
    if (!row) missing = 'receipt line ' + state.pair;
    else {
      row.click();                                  // the page's own "show the clause" action
      const hits = [...document.querySelectorAll('.pulse')];
      hits.forEach(h => h.classList.remove('pulse'));
      ring(row.getBoundingClientRect());
      const rs = hits.map(h => h.getBoundingClientRect());
      if (!rs.length) missing = 'clause for receipt line ' + state.pair;
      else {
        const left = Math.min(...rs.map(x => x.left)), top = Math.min(...rs.map(x => x.top));
        ring({ left, top, width: Math.max(...rs.map(x => x.right)) - left, height: Math.max(...rs.map(x => x.bottom)) - top });
      }
    }
  } else if (focus !== 'none') {
    const target = find(focus);
    if (!target) missing = focus;
    else {
      if (focus === 'ask') target.scrollIntoView({ block: 'center' });
      const b = target.getBoundingClientRect();
      // the total's line box touches the sentence above it, so its ring starts lower
      ring(focus === 'total' ? { left: b.left, top: b.top + 13, width: b.width, height: b.height - 13 } : b);
    }
  }
  if (state.panel) {
    const left = document.querySelector('.contract')?.getBoundingClientRect();
    const box = left && left.width > 250 ? left : { left: 24, top: 110, width: 600 };
    const p = document.createElement('div');
    p.style.cssText = `position:absolute;left:${Math.max(12, box.left)}px;top:${Math.max(70, box.top)}px;width:${Math.min(box.width, 640)}px;box-sizing:border-box;background:#fff;border:3px solid #007A3D;border-radius:10px;padding:20px 22px;color:#0B2A1A`;
    const rows = [['AI', 'Finds the clauses and quotes them', 'gpt-oss-120b on Groq'], ['CODE', 'Checks each quote is really in the contract', 'Quotes it cannot find are dropped'], ['CODE', 'Does all the arithmetic', 'The AI never writes the total']];
    p.innerHTML = rows.map(([who, a, b], i) => `<div style="display:flex;gap:16px;align-items:center;padding:14px 0;${i ? 'border-top:1px solid #cfe0d6;' : ''}visibility:${i < state.panel ? 'visible' : 'hidden'}">`
      + `<b style="flex:none;width:72px;text-align:center;background:${i ? '#0B2A1A' : '#007A3D'};color:#fff;border-radius:6px;padding:9px 0 7px;font-size:19px;line-height:1.1">${who}</b>`
      + `<span><b style="display:block;font-size:22px;line-height:1.25">${a}</b><span style="font-size:18px;line-height:1.35">${b}</span></span></div>`).join('');
    o.append(p);
    const q = p.getBoundingClientRect();
    for (const k of ['total', 'chart']) for (const e of all(k).slice(0, 1)) {
      const r = e.getBoundingClientRect();
      if (q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) return { missing, covers: k };
    }
  }
  if (state.card) {
    const c = document.createElement('div');
    c.style.cssText = 'position:absolute;inset:0;background:#007A3D;color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 110px';
    c.innerHTML = '<div style="font-size:112px;font-weight:800;line-height:1;letter-spacing:-.02em">Leaving Day</div>'
      + '<div style="font-size:38px;font-weight:600;margin-top:18px">Drag the day you leave. See what the contract charges you.</div>'
      + '<div style="font-size:34px;font-weight:700;margin-top:64px">leaving-day.harithnabilf.workers.dev</div>'
      + '<div style="font-size:34px;font-weight:700;margin-top:10px">github.com/harithnabilf/leaving-day</div>'
      + '<div style="font-size:24px;margin-top:64px">Built with Claude Code and AI agents. Narration is a synthetic voice.</div>';
    o.append(c);
  }
  return { missing };
}

// Presses the real "Ask them to change it" button and waits for the live answer. Without one, the button itself is shown.
async function askLive(page) {
  await page.evaluate(() => document.querySelector('#lines .line.due .link')?.click());
  const ok = await page.waitForFunction(() => {
    const p = document.getElementById('askPanel'), b = document.getElementById('askBody'), c = document.getElementById('askCopy');
    if (b.classList.contains('bad')) return 'bad';
    return !p.hidden && !c.hidden && b.textContent.trim().length > 40 ? 'ok' : false;
  }, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => 'timeout');
  log('live ask message:', ok);
  if (ok !== 'ok') await page.evaluate(() => document.getElementById('askClose').click());
}

async function record() {
  const tl = await narrate();
  const { P, C } = plan(tl);
  log(`narration ready, ${tl.total.toFixed(1)} s, ${P.length} page changes, ${C.length} captions`);
  const index = Object.fromEntries(Object.values(tl.figures).map(f => [f.id, f.index]));
  await takeLock();
  fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
  const page = await open(VIEW, SCALE);
  log('page open');
  const seen = new Map(), warned = new Set();
  let sample = null;
  for (const x of P) {
    const key = JSON.stringify(x.state);
    if (!seen.has(key)) {
      const s = x.state;
      if (s.focus === 'paste') { await page.click('[data-pick="paste"]'); await page.evaluate(() => document.activeElement?.blur()); sample = null; }
      else if (s.sample !== sample) { await page.evaluate(i => window.LD.loadSample(i), index[s.sample]); sample = s.sample; await settle(page); }
      if (s.focus !== 'paste') await page.evaluate((m, n) => { window.LD.setNotice(n); window.LD.setMonth(m); }, s.month, s.notice);
      if (s.focus === 'ask') await askLive(page);
      await settle(page);
      const res = await page.evaluate(overlay, SEL, s);
      if (res.covers) throw new Error(`the AI panel covers the ${res.covers}`);
      if (res.missing && !warned.has(res.missing)) { warned.add(res.missing); log(`WARNING: nothing on the page matches "${res.missing}", no ring drawn`); }
      const file = path.join(FRAMES, `p${String(seen.size).padStart(4, '0')}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
      seen.set(key, file);
    }
    x.file = seen.get(key);
  }
  log(`${seen.size} page frames captured`);
  await page.setViewport({ ...STRIP, deviceScaleFactor: SCALE });
  for (const [i, x] of C.entries()) {
    await page.evaluate(text => {
      document.documentElement.style.cssText = 'margin:0;background:#0B2A1A'; window.scrollTo(0, 0);
      let c = document.getElementById('ldc');
      if (!c) { c = document.createElement('div'); c.id = 'ldc'; document.documentElement.append(c); }
      c.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0B2A1A;color:#fff;font:600 32px/1.1 Overpass,Arial,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;padding:4px 40px 0';
      c.textContent = text;
    }, x.text);
    await settle(page);
    x.file = path.join(FRAMES, `c${String(i).padStart(3, '0')}.jpg`);
    await page.screenshot({ path: x.file, type: 'jpeg', quality: 90 });
  }
  await browser.close(); browser = null;
  log('captions captured, encoding');
  encode(tl, P, C, path.join(OUT, 'leaving-day.mp4'));
}

async function shots() {
  const f = await figures();
  await takeLock();
  const page = await open({ width: 1500, height: 1000 }, 1);
  fs.mkdirSync(OUT, { recursive: true });
  for (const [file, x, month] of [['shot1.png', f.t, 5], ['shot2.png', f.t, f.t.cliffMonth], ['shot3.png', f.j, f.j.month]]) {
    await page.evaluate(i => window.LD.loadSample(i), x.index);
    await settle(page);
    await page.evaluate(m => { window.LD.setNotice(false); window.LD.setMonth(m); window.scrollTo(0, 0); }, month);
    await settle(page);
    await page.screenshot({ path: path.join(OUT, file) });
    log('wrote', path.join(OUT, file));
  }
}

async function dry() {
  const tl = await narrate(), { P, C } = plan(tl);
  log(`${tl.total.toFixed(1)} s, ${P.length} page changes, ${new Set(P.map(x => JSON.stringify(x.state))).size} different, ${C.length} captions`);
  await takeLock();
  fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
  const colours = ['white', 'green', 'gray'].map((c, i) => {
    const p = path.join(FRAMES, `d${i}.jpg`), q = path.join(FRAMES, `e${i}.jpg`);
    ffmpeg(['-f', 'lavfi', '-i', `color=${c}:s=1920x960`, '-frames:v', '1', p]);
    ffmpeg(['-f', 'lavfi', '-i', `color=${c}:s=1920x120`, '-frames:v', '1', q]);
    return [p, q];
  });
  P.forEach((x, i) => { x.file = colours[i % 3][0]; });
  C.forEach((x, i) => { x.file = colours[(i + 1) % 3][1]; });
  encode(tl, P, C, path.join(FRAMES, 'dry.mp4'));
}

try {
  const run = { video: record, shots, dry }[mode];
  if (!run) throw new Error('use: node record.mjs video|shots|dry [url]');
  await run();
  log('finished');
  await stop(0);
} catch (e) {
  console.error('FAILED:', e.message);
  await stop(1);
}
