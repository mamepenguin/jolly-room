// What an instance does in the page, way by way: it arrives, the props come to hand, nothing goes through the body.
const FURNITURE = ['Table', 'Armchair', 'Bed', 'Desk', 'Office_Chair', 'Office_Chair_Base', 'Bookshelf', 'Nightstand', 'Floor_Lamp', 'Xmas_Tree', 'Corner', 'Hobby', 'Pouf', 'Basket', 'Corner_Plant'];
// how far the hand may be from a prop's grip as it is picked up: a reach fits within the character's
// tolerance (reach.tolerance), the bend lands near it, and a small gap reads as a pick
const PICK_REACH = 0.18;
const GRAZE = 5;
// a sitter sinks into the cushion of the seat; past other furniture only the fur brushes
const SINK = 0.15, BRUSH = 0.10;
// a turning page of a finer book sweeps the fur
const PAGE = 25;

// What stands in the room for a body to meet, and which of it is sat or lain on: asked of the room itself, so that a room of
// other furniture is judged by its own. Walls, what a state shows or hides, and what lies flat are left out; what stands
// on the floor in one season only counts all year.
export const standing = async (inst) => {
  const { loadConfig } = await import(new URL('js/core/config.js', location.href).href);
  const { room: pack } = await loadConfig(inst);
  const held = new Set(Object.values(window.__museRoles.ways()).flat().flatMap((w) => Object.values(w.bind)));
  const root = window.__studio.scene.getObjectByName('Room_Root'), box = (n) => window.__museMotion.boxOf(n);
  const not = new Set([...(pack.cutaway ?? []).flatMap((c) => c.nodes), ...Object.values(pack.states).flatMap((s) => [...(s.show ?? []), ...(s.hide ?? [])])]);
  const seasonal = new Set(Object.keys(window.__studio.toggles));
  const loose = Object.keys(pack.props ?? {}).filter((n) => !held.has(n)).map((n) => `Prop_${n}`).filter((n) => box(n)[0][1] < 0.1);
  const names = [...root.children.filter((o) => o.children.length && !not.has(o.name) && (!seasonal.has(o.name) || box(o.name)[0][1] < 0.1) && !/^(Prop_|Floor$|Island|Plinth|Footing|Turf|Stones|Snow_)/.test(o.name)).map((o) => o.name), ...loose]
    .filter((n) => { const [lo, hi] = box(n); return hi[1] > 0.14 && lo[1] < 1.1; });
  const at = window.__museInfo().places, over = (n, [x, y, z]) => { const [lo, hi] = box(n); return x > lo[0] && x < hi[0] && z > lo[2] && z < hi[2] && lo[1] < y && hi[1] > y - 0.15; };
  const seats = names.filter((n) => Object.values(at).some((p) => over(n, p)));
  const bare = Object.keys(at).filter((k) => pack.roles.places[k] && !names.some((n) => over(n, at[k])));
  // what a stander looks at: anything but the shell of the room, within a metre before it
  const things = root.children.filter((o) => o.children.length && !/^(Floor$|Island|Plinth|Footing|Turf|Stones|Snow_)/.test(o.name)).map((o) => box(o.name)).filter(([lo, hi]) => Math.max(hi[0] - lo[0], hi[2] - lo[2]) < 2.6);
  const blank = Object.entries(pack.walk.stand).filter(([k]) => pack.roles.places[k]?.stand && Number.isFinite(pack.walk.face?.[k])).filter(([k, [x, z]]) => {
    const f = (pack.walk.face[k] * Math.PI) / 180;
    return ![0.2, 0.35, 0.5, 0.65, 0.8, 0.95].some((d) => { const p = [x + d * Math.sin(f), z + d * Math.cos(f)]; return things.some(([lo, hi]) => p[0] > lo[0] && p[0] < hi[0] && p[1] > lo[2] && p[1] < hi[2]); });
  }).map(([k]) => k);
  // a held prop is judged against boxes, and the box of a tree or of what stands on a table is mostly the air beside it
  return { names, seats, bare, blank, onFloor: names.filter((n) => box(n)[0][1] < 0.1 && !seasonal.has(n)) };
};

/**
 * Every way at every place of an instance, and the walks between every pair of places.
 * @param {(name: string, ok: boolean, detail: any) => void} check
 * @param {string[]} errors  the page's errors are added to it
 * @param {{depth?: boolean, at?: string}} [opt]  depth: furniture is judged by how deep it reaches into the trunk, for meshes too dense to count by vertices
 */
export async function waysInPage(browser, url, inst, check, errors, { depth = false, at = '12:00' } = {}) {
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${inst}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${inst}: ${e}`));
  await page.goto(`${url}?instance=${inst}&date=2026-12-18&at=${at}&seed=3`);
  await page.waitForFunction(() => window.__museStatus === 'loaded', null, { timeout: 120000 });
  const { names: furniture, seats, onFloor, bare } = depth ? await page.evaluate(standing, inst) : { names: FURNITURE, seats: [], onFloor: FURNITURE };
  if (bare) check(`${inst}: there is something to sit or lie on at every seat (${bare.join(', ') || 'all'})`, !bare.length, bare);
  const through = (hits) => Object.entries(hits).some(([k, v]) => !depth || v > (seats.includes(k) ? SINK : BRUSH));
  console.log(`${inst}: a body may meet ${furniture.join(', ')}${seats.length ? `; sat or lain on: ${seats.join(', ')}` : ''}`);
  const ways = await page.evaluate(() => window.__museRoles.ways());
  const all = Object.entries(ways).flatMap(([id, list]) => list.map((w) => ({ id, ...w })));
  // the props a way takes rest on what is under them: not floating, and no corner sunk into the furniture
  const taken = [...new Set(all.flatMap((w) => Object.values(w.bind)))];
  const gaps = await page.evaluate((names) => Object.fromEntries(names.map((n) => [n, window.__museMotion.restGap(n)])), taken);
  const off = Object.entries(gaps).filter(([, g]) => !g || Math.abs(g.gap) > 0.01);
  check(`${inst}: the ${taken.length} props the ways take lie on a surface, within 1 cm (${off.map(([n, g]) => `${n} ${g?.gap}`).join(', ') || 'all'})`, !off.length, gaps);
  // each way at each place: arrives, its main action plays, bound props come to hand, nothing through the body
  for (const w of all) {
    const r = await page.evaluate(({ w, furniture, onFloor, depth }) => {
      const M = window.__museMotion;
      window.__museRoles.walk(w.id, w.way, w.place);
      M.finishWalk();
      for (let i = 0; i < 2000 && (M.state().action || M.state().errand || M.state().walking); i++) M.simulate(0.1);
      const st0 = M.state();
      const clip = M.mainAction();
      let reach = {}, held = {}, hits = {};
      if (clip) {
        M.play(clip);
        for (let t = 0; t < 30 && M.state().action === clip; t += 0.1) {
          M.simulate(0.1);
          const p = M.props();
          for (const [name, v] of Object.entries(p.props)) if (v.hold > 0 && Math.hypot(...v.at.map((x, i) => x - v.rest[i])) > 0.01 && reach[name] === undefined) reach[name] = p.reach[v.slot];
          for (const [name, v] of Object.entries(p.props)) {
            if (!(v.hold > 0) || Math.hypot(...v.at.map((x, i) => x - v.rest[i])) < 0.05) continue;
            // the furniture's box is the whole piece: the one the prop lies on also holds the air over it
            const on = M.restGap(name)?.on ?? '';
            const h = M.propHits(onFloor.filter((f) => !on.startsWith(f)), 3).hits[name];
            held[name] = Math.max(held[name] ?? 0, Object.values(h).reduce((a, b) => a + b, 0));
          }
        }
      }
      if (M.state().shown) for (const [k, v] of Object.entries(depth ? M.bodyDepth(furniture) : M.bodyHits(furniture, 0.85))) if (v) hits[k] = v;
      return { st: st0, clip, reach, held, hits, bound: M.props().bound };
    }, { w, furniture, onFloor, depth });
    const label = `${inst} ${w.id}/${w.way}@${w.place}`;
    const want = Object.values(w.bind);
    const far = Object.entries(r.reach).filter(([, v]) => !(v < PICK_REACH));
    // a held prop grazing a few vertices of furniture does not read as passing through it
    const graze = depth ? PAGE : GRAZE;
    const inBody = Object.entries(r.held).filter(([, v]) => v > graze);
    const grazed = Object.entries(r.held).filter(([, v]) => v > 0 && v <= graze).map(([n, v]) => `${n} ${v}`);
    check(`${label}: at ${r.st.activity}, ${r.clip ?? '-'}; picked ${JSON.stringify(r.reach)}; bound ${JSON.stringify(r.bound)}; hits ${JSON.stringify(r.hits)}${grazed.length ? `; grazes ${grazed}` : ''}`,
      r.st.activity === w.id && !r.st.walking && !far.length && !inBody.length && !through(r.hits) && Object.entries(w.bind).every(([s, p]) => r.bound[s] === p) && Object.keys(r.bound).length === want.length,
      { r, bind: w.bind });
  }
  // walks between every pair of places: nothing through the body on the way
  const places = [...new Map(all.filter((w) => !['door'].includes(w.place)).map((w) => [`${w.place}|${w.pose}`, w])).values()];
  let worst = {}, pairs = 0;
  const grazes = [];
  for (const a of places) {
    const r = await page.evaluate(({ a, places, furniture, depth }) => {
      const M = window.__museMotion;
      const out = [];
      for (const b of places) {
        if (b === a) continue;
        window.__museRoles.walk(a.id, a.way, a.place);
        M.finishWalk();
        window.__museRoles.walk(b.id, b.way, b.place);
        const hits = {};
        let steps = 0;
        for (let t = 0; t < 60; t += 0.1) {
          M.simulate(0.1, 1 / 30);
          const st = M.state();
          if (['walk', 'turn', 'stop'].includes(st.segment) && ++steps % 2 === 0) for (const [k, v] of Object.entries(depth ? M.bodyDepth(furniture) : M.bodyHits(furniture, 0.85))) if (v) hits[k] = Math.max(hits[k] ?? 0, v);
          if (!st.walking && !st.segment) break;
        }
        out.push({ to: `${b.place}|${b.pose}`, hits, arrived: !M.state().walking });
      }
      return out;
    }, { a, places, furniture, depth });
    for (const x of r) {
      pairs++;
      // a few vertices of the fur's edge grazing a box corner do not read as walking through
      const total = Object.values(x.hits).reduce((p, q) => p + q, 0);
      if ((depth ? through(x.hits) : total > GRAZE) || !x.arrived) worst[`${a.place}|${a.pose} → ${x.to}`] = x;
      else if (total && !depth) grazes.push(`${a.place}|${a.pose} → ${x.to} ${JSON.stringify(x.hits)}`);
    }
  }
  check(`${inst}: ${pairs} walks between ${places.length} places, nothing through the body, every one arrives (${Object.keys(worst).length} bad; grazes ${grazes.join('; ') || 'none'})`, !Object.keys(worst).length, worst);
  await page.close();
}
