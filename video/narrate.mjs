// Fills script.json with figures from ../public, makes one mp3 per scene, and writes out/timeline.json.
//   node narrate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const ROOT = import.meta.dirname, OUT = path.join(ROOT, 'out'), PUB = path.join(ROOT, '..', 'public');
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const num = n => Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function figures() {
  const load = f => import(pathToFileURL(path.join(PUB, f)).href);
  const engine = await load('engine.js'), { SAMPLES } = await load('samples.js');
  const opts = { gaveNotice: false };
  const one = (kind, month) => {
    const s = SAMPLES.find(x => x.reading.kind === kind);
    if (!s) throw new Error(`no ${kind} sample in samples.js`);
    const r = s.reading, term = r.facts.term_months.value || 24;
    const at = m => engine.costAt(r, m, opts), cost = at(month);
    const cliff = engine.cliffs(r, opts)[0];
    const f = { id: s.id, index: SAMPLES.indexOf(s), term, month, total: cost.total, lines: cost.lines.length,
      linesWord: WORDS[cost.lines.length] ?? String(cost.lines.length) };
    if (cliff) Object.assign(f, { cliffMonth: cliff.month, cliffBeforeMonth: cliff.month - 1, cliffBefore: cliff.before, cliffAfter: cliff.after, cliffSaves: cliff.saves });
    return f;
  };
  return { t: one('tenancy', 5), j: one('job', 6), s: one('subscription', 6) };
}

export function fill(script, fig) {
  const get = (_, expr) => {
    const [key, fmt] = expr.split('|'), v = key.split('.').reduce((o, k) => o?.[k], fig);
    if (v === undefined) throw new Error(`no figure for ${key}`);
    if (fmt === 'cap') return `RM ${num(v)}`;
    if (fmt === 'say') return v === 0 ? 'nothing' : `${Number.isInteger(v) ? '' : 'about '}${Math.round(v).toLocaleString('en-US')} ringgit`;
    return String(v);
  };
  return JSON.parse(JSON.stringify(script).replace(/\{\{([^}]+)\}\}/g, get));
}

const exec = promisify(execFile);
const run = async (cmd, args) => (await exec(cmd, args, { encoding: 'utf8', timeout: 60000 })).stdout;
const seconds = async f => parseFloat(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

export async function narrate() {
  fs.mkdirSync(OUT, { recursive: true });
  const fig = await figures();
  const script = fill(JSON.parse(fs.readFileSync(path.join(ROOT, 'script.json'), 'utf8')), fig);
  let scenes;
  const speak = rate => Promise.all(script.scenes.map(async sc => {
    const text = sc.lines.map(l => l.say).join(' '), mp3 = path.join(OUT, `${sc.id}.mp3`), tag = path.join(OUT, `${sc.id}.txt`);
    const want = `${script.voice} ${rate}\n${text}`;
    if (!fs.existsSync(mp3) || !fs.existsSync(tag) || fs.readFileSync(tag, 'utf8') !== want) {
      for (let i = 0; ; i++) {
        try { await run('edge-tts', ['--voice', script.voice, `--rate=${rate}`, '--text', text, '--write-media', mp3]); break; }
        catch (e) { if (i === 2) throw e; }
      }
      fs.writeFileSync(tag, want);
    }
    return { ...sc, mp3, speech: await seconds(mp3) };
  }));
  const sum = () => scenes.reduce((a, s) => a + s.speech + (s.hold ?? script.gap), 0);
  scenes = await speak(script.rate);
  if (sum() > script.max_seconds) scenes = await speak('+14%');
  const total = sum();
  if (total > script.max_seconds) throw new Error(`narration is ${total.toFixed(1)} s, over ${script.max_seconds}`);
  const pad = Math.max(0, script.min_seconds - total) / scenes.length;
  let t = 0;
  for (const s of scenes) { s.start = t; s.length = s.speech + (s.hold ?? script.gap) + pad; t += s.length; }
  const timeline = { total: t, figures: fig, scenes };
  fs.writeFileSync(path.join(OUT, 'timeline.json'), JSON.stringify(timeline, null, 1));
  return timeline;
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const tl = await narrate();
  for (const s of tl.scenes) console.log(`${s.start.toFixed(2).padStart(6)}  ${s.id}  ${s.speech.toFixed(2)} s  ${s.lines.map(l => l.say).join(' ')}`);
  console.log('total', tl.total.toFixed(2), 's');
}
