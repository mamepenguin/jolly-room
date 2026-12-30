// The hand points of each character's reaches, in the frame of the character at a place (right, up,
// forward): measured by posing the rig at one seat and one stand place, for the character pack's
// "reach".
//   node scripts/measure_reach.mjs URL INSTANCE [--write PACK.json]
// --write puts them in as "reach" of that character pack. Every hand point follows from the body (shoulders, elbows, the
// instance's scale), so a new body needs them measured again; without it the hand stops short of a cup or runs through it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '../tests/browser.mjs';

const args = process.argv.slice(2);
const w = args.indexOf('--write'), target = w < 0 ? null : args.splice(w, 2)[1];
const [base = '', ...others] = args;
const url = base.replace(/\/$/, '').replace(/([^/])$/, (m) => (base.endsWith('.html') ? m : `${m}/index.html`));
if (others.length !== 1) { console.error('usage: node scripts/measure_reach.mjs URL INSTANCE [--write PACK.json]'); process.exit(2); }
const ARMS = { L: ['armL'], R: ['armR'], both: ['armL', 'armR'] };

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const out = {};
const reaches = {};
const scales = {};
for (const inst of others) {
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  await page.goto(`${url}?instance=${inst}&date=2026-12-18&at=12:00&seed=3&quality=phone`, { timeout: 240000 });
  await page.waitForFunction(() => window.__museStatus === 'loaded', null, { timeout: 240000 });
  out[inst] = {};
  // any seat and any place to stand will do: the hand points are told from the place
  const found = await page.evaluate(async (inst) => {
    const { loadConfig } = await import(new URL('js/core/config.js', location.href).href);
    const { instance, character, room } = await loadConfig(inst);
    const ways = Object.entries(window.__museRoles.ways()).flatMap(([id, l]) => l.map((q) => ({ ...q, id })));
    return { reach: character.reach, scale: instance.characterScale, at: Object.fromEntries(['seat', 'stand'].flatMap((kind) => {
      const w = ways.find((q) => character.poses[q.pose].kind === kind && !q.away && (kind === 'seat' || room.walk.face?.[q.place] !== undefined));
      return w ? [[kind, [w.id, w.way, w.place]]] : [];
    })) };
  }, inst);
  reaches[inst] = found.reach;
  scales[inst] = found.scale;
  if (!reaches[inst]) throw new Error(`${inst}: the character pack has no reach to start from`);
  for (const [kind, [id, way, place]] of Object.entries(found.at)) {
    out[inst][kind] = await page.evaluate(({ id, way, place, kind, reaches, arms }) => {
      const M = window.__museMotion;
      window.__museRoles.walk(id, way, place);
      M.finishWalk();
      M.simulate(0.5);
      const res = {};
      for (const [name, r] of Object.entries(reaches)) {
        res[name] = {};
        for (const [hand, list] of Object.entries(arms)) {
          const ch = { 'body.pitch': r.pitch, 'body.yaw': r.yaw };
          for (const a of list) { ch[`${a}.lift`] = r.lift; ch[`${a}.out`] = r.out; }
          M.poseHere(ch);
          res[name][hand] = M.handsIn(place, kind)[hand];
        }
      }
      M.paused(false);
      return res;
    }, { id, way, place, kind, reaches: reaches[inst][kind], arms: ARMS });
  }
  await page.close();
}
await browser.close();
for (const inst of others) {
  const { tolerance, arms, scale, ...kinds } = reaches[inst];
  const measured = { tolerance, scale: scales[inst], arms };
  for (const [kind, set] of Object.entries(kinds)) {
    measured[kind] = {};
    for (const [name, r] of Object.entries(set)) {
      const hand = out[inst][kind]?.[name] ?? r.hand;
      const off = Math.max(...Object.keys(hand).map((h) => Math.hypot(...hand[h].map((x, i) => x - (r.hand?.[h]?.[i] ?? Infinity)))));
      console.log(`${inst} ${kind} ${name}: ${JSON.stringify(hand)}${off > 0.01 ? `  was ${(off * 100).toFixed(1)} cm elsewhere in the pack` : ''}`);
      measured[kind][name] = { ...r, hand };
    }
  }
  if (target) {
    const pack = JSON.parse(fs.readFileSync(target, 'utf8'));
    fs.writeFileSync(target, JSON.stringify({ ...pack, reach: measured }));
    execFileSync('python3', [fileURLToPath(new URL('packs.py', import.meta.url)), target]);
    console.log(`wrote reach into ${target}`);
  }
}
