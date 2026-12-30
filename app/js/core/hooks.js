// Measuring hooks on window for automated checks (Playwright), and ways to start what nothing on the
// page starts yet; nothing on the page calls them.
//   __museStatus            'loading' | 'loaded' | 'failed' (set by main.js)
//   __museInfo()            what was loaded: packs, parts, accessories, material colours, places
//   __camState()            camera, its goal and the current home
//   __viewCharacter(az, el) the camera on the whole body from az degrees off the way it faces
//   __viewRoom(az, el, k)   the camera on the whole room from az degrees off its front, k times as far as at home
//   __viewFrom(from, to, fov)  the camera at a point, looking at another: [x, y, z] in metres, y up
//   __framing()             screen boxes of the character and its face, and of the UI
//   __museSolo(ground, soft)  only the character, on a plain ground: to lay beside a reference picture;
//                           soft: in the even light of a photo studio of that strength, from over the camera's left shoulder
//   __renderLoad()          triangles and draw calls of the scene and of the character alone
//   __museFps(ms)           frames per second over a window
//   __still()               ends any walk and holds the character at rest (its pose without motion),
//                           and the rain and snow where they are
//   __museLife              the day plan: { plan(date), at(date, 'HH:MM'), now(), setTime('HH:MM' | null) }
//   __museMemory            the memories: { shown(), slots(), visit(), talk(), card() }
//   __museBring(args)       brings a find in from where one goes out and sets it on a shelf slot (director.bring):
//                           { shape, slot?: the one reached most easily, lines: [on coming in, on showing it] }
//   __museParcel(args)      brings a parcel in (director.deliver): { icon | photo: url, lines: { guess, open }, wait: s, slot? }; .open(), .waits(), .state() of the ones that come of themselves (deliveries.js)
//   __museOuting            the walk: { set(outings keys), returning(), shelf() }
//   __museBirds             the birds, null where none come: birdwatch.js { here, coming, day(date), call(), let(kind id, seconds), seek(t, hold), ... }
//   __museSky               the season and weather: { at(date, 'HH:MM'), day(date), now(), room(), hold(s | null), particles(bool) }
//   __museMotion            the motion: { state(), events, linger(), play(clip), playOver(clip), errand(name), props(), tap(x, y), pet(), hitAt(x, y), pose(channels), quiet(bool),
//                           screenOf(node), rectOf(node), boxOf(node), bodyHits(parts), bodyDepth(parts), clearance(parts), cuts(node, parts), thaw(), finishWalk(), simulate(s), trace(s) }
import { bringFind, bringParcel, easiestSlot, planParcel } from './bringing.js';

export function installHooks(ctx) {
  const { THREE, renderer, scene, camera, controls, characterGroup, camGoal, cfg } = ctx;

/** A named part of the room, or a prop, which stands beside the room in the scene. */
const partOf = (room, name) => room.root.getObjectByName(name) ?? room.props?.[name.replace(/^Prop_/, '')]?.object;
const within = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };

/** Points all over a shape, at most `step` apart: a plain box has vertices at its corners only, and a body fits between them. */
function surfacePoints(geometry, step) {
  const pos = geometry.attributes.position, index = geometry.index, out = [], [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i + 2 < (index?.count ?? pos.count); i += 3) {
    [a, b, c].forEach((q, k) => q.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k));
    const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step) || 1;
    for (let j = 0; j <= n; j++) for (let k = 0; k <= n - j; k++) out.push(new THREE.Vector3().addScaledVector(a, j / n).addScaledVector(b, k / n).addScaledVector(c, (n - j - k) / n));
  }
  return out;
}

  let skin = null;   // the trunk's radius by height and by the way round, of the body in use
  /** The trunk as an ellipsoid in its mesh's box, in the mesh's space. A skin of one piece holds the limbs too: they are left out.
   *  dressed: with the clothes that go right round it and take the place of the skin under them; a beak or a tail does not. */
  function trunk(character, shrink, dressed = false) {
    const body = character.root.getObjectByName(cfg.character.names.body);
    const meshes = body.isMesh ? [body] : body.children.filter((o) => o.isMesh);
    const box = new THREE.Box3(), v = new THREE.Vector3();
    const round = ({ geometry: g }, into) => {
      const skin = g.attributes._skin, pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) if (!skin || skin.getZ(i) < 128) into.expandByPoint(v.fromBufferAttribute(pos, i));
      return into;
    };
    meshes.forEach((o) => round(o, box));
    const bare = box.getSize(new THREE.Vector3());
    if (dressed) character.root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes._skin || meshes.includes(o)) return;
      const worn = round(o, new THREE.Box3()), size = worn.getSize(new THREE.Vector3());
      if (size.x > bare.x * 0.7 && size.z > bare.z * 0.7) box.union(worn);
    });
    const mesh = meshes[0], c = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(shrink / 2), reach = half.length() * 1.5;
    /** A point of the mesh's frame (in place) as seen from the middle of the trunk at rest, however it is bent now. */
    const from = (p) => (character.straighten && p.distanceTo(c) < reach ? character.straighten(p) : p).sub(c);
    return { mesh, half, from };
  }

  window.__museMood = ctx.mood ?? null;
  window.__museActions = ctx.actions ?? null;
  window.__museAutonomy = ctx.autonomy ?? null;
  window.__museInfo = () => {
    const { character, room, look, activity } = ctx.get();
    const meshes = [], mats = new Map();
    character.root.traverse((o) => {
      if (!o.isMesh) return;
      meshes.push(o.name);
      for (const m of [o.material].flat()) mats.set(m.name, m);
    });
    const world = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4));
    return {
      instance: cfg.instance.name,
      packs: { character: cfg.character.id, room: cfg.room.id, behavior: cfg.behavior.id },
      look, activity: activity.id,
      accessories: Object.fromEntries(Object.entries(character.accessories)
        .map(([k, o]) => [k, { visible: o.visible, default_visible: o.userData.default_visible }])),
      hasBody: Boolean(character.root.getObjectByName(cfg.character.names.body)),
      meshes: meshes.sort(),
      materials: [...mats.keys()].sort(),
      colors: Object.fromEntries([...mats].filter(([, m]) => m.color).map(([n, m]) => [n, m.color.getHexString()])),
      characterWorld: world(character.root),
      placedWorld: world(characterGroup),
      places: Object.fromEntries(Object.entries(room.places).map(([k, a]) => [k, world(a)])),
      steamOrigins: room.steamOrigins ? room.steamOrigins().map((v) => v.toArray().map((x) => +x.toFixed(4))) : [],
      steamVisibleCount: room.steamVisibleCount ? room.steamVisibleCount() : 0,
      cupWorld: room.props?.cup?.object ? world(room.props.cup.object) : null,
      exprVisible: Object.fromEntries([
        'Eye_L', 'Eye_R', 'Eye_L_Highlight', 'Eye_R_Highlight',
        'Eye_L_HappyArc', 'Eye_R_HappyArc', 'Eye_L_ClosedArc', 'Eye_R_ClosedArc',
        'Eye_L_Brow', 'Eye_R_Brow', 'Mouth', 'Mouth_Grin', 'Xmas_Tree', 'Season_Chime',
        'Prop_Meal', 'Prop_Slippers_Day', 'Prop_Slippers_Sleep', 'Prop_Duvet_Day', 'Prop_Duvet_Sleep',
        'Prop_Guitar', 'Prop_Blanket', 'Prop_Notebook',
      ].map((n) => {
        const o = character.root.getObjectByName(n) ?? room.root.getObjectByName(n);
        return [n, o ? o.visible : null];
      })),
      doorParts: (() => {
        const door = room.root.getObjectByName('Door');
        if (!door) return null;
        const out = {};
        door.traverse((o) => { if (o.isMesh) out[o.material?.name ?? o.name] = o.visible; });
        return out;
      })(),
      blushEmissive: (() => {
        let v = null;
        character.root.traverse((o) => {
          if (o.isMesh && o.material?.name === 'Mat_Blush') v = +(o.material.emissiveIntensity ?? 0).toFixed(4);
        });
        return v;
      })(),
    };
  };

  window.__camState = () => {
    const { home, closeUp } = ctx.get();
    return {
      position: camera.position.toArray(), target: controls.target.toArray(), offset: camGoal.currentOffset ?? 0,
      moving: camGoal.active, closeUp,
      home: home && { kind: home.kind, position: home.position.toArray(), target: home.target.toArray(), offset: home.offset },
    };
  };

  window.__viewCharacter = ctx.view;
  window.__viewRoom = (az = 0, el = 24, k = 1) => {
    const { home } = ctx.get(), a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
    const far = home.position.distanceTo(home.target) * k;
    camGoal.active = false;
    controls.target.copy(home.target);
    camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(far).add(home.target);
    controls.update();
  };
  window.__viewFrom = (from, to, fov) => {
    camGoal.active = false;
    controls.minDistance = 0; controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI;
    if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    controls.target.set(...to); camera.position.set(...from); controls.update();
  };
  window.__museMemory = ctx.memory;
  /** The ways of the activities in this room, and one forced now (roles.js). */
  window.__museRoles = ctx.roles;

  window.__framing = () => {
    const { character } = ctx.get();
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    const W = window.innerWidth, H = window.innerHeight;
    const toPx = (v) => { const p = v.clone().project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
    const visible = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const rectOfMeshes = (meshes, step = 1) => {
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, n = 0, on = 0;
      const v = new THREE.Vector3();
      for (const m of meshes) {
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += step) {
          const [x, y] = toPx(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
          l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
          n++; if (x >= 0 && x <= W && y >= 0 && y <= H) on++;
        }
      }
      return { rect: [l, t, r, b].map((x) => Math.round(x)), onScreen: n ? +(on / n).toFixed(3) : 0 };
    };
    const ui = Object.fromEntries([['time', '#time-display'], ['closer', '#btn-closer'], ['reset', '#btn-reset'], ['tabs', '.time-tabs']]
      .map(([k, sel]) => { const r = document.querySelector(sel).getBoundingClientRect(); return [k, [r.left, r.top, r.right, r.bottom]]; }));
    const chip = document.getElementById('weather-chip');
    if (chip?.textContent) { const r = chip.getBoundingClientRect(); ui.weather = [r.left, r.top, r.right, r.bottom]; }
    const area = ([l, t, r, b]) => Math.max(0, r - l) * Math.max(0, b - t);
    const clip = ([l, t, r, b], [L, T, R, B]) => [Math.max(l, L), Math.max(t, T), Math.min(r, R), Math.min(b, B)];
    const underUi = (rect) => {
      const a = area(clip(rect, [0, 0, W, H]));
      if (!a) return 0;
      return +(Object.values(ui).reduce((s, u) => s + area(clip(clip(rect, [0, 0, W, H]), u)), 0) / a).toFixed(3);
    };
    const meshes = [];
    character.root.traverse((o) => { if (o.isMesh && visible(o)) meshes.push(o); });
    const body = rectOfMeshes(meshes, 7);
    const faceNode = character.root.getObjectByName(cfg.character.names.face);
    const face = faceNode ? rectOfMeshes(faceNode.isMesh ? [faceNode] : faceNode.children.filter((c) => c.isMesh)) : null;
    return {
      viewport: [W, H], ui,
      character: { rect: body.rect, widthShare: +((body.rect[2] - body.rect[0]) / W).toFixed(3), onScreen: body.onScreen, underUi: underUi(body.rect) },
      face: face && { rect: face.rect, widthPx: face.rect[2] - face.rect[0], heightPx: face.rect[3] - face.rect[1] },
    };
  };

  window.__museSolo = (ground = '#f2f2f2', soft = 0) => {
    for (const o of scene.children) if (o !== characterGroup && !o.isLight) o.visible = false;
    scene.background = new THREE.Color(ground);
    if (soft) studioLight(soft);
  };

  /** One and the same light at every point of the probe volume. */
  function studioLight(gain) {
    const key = new THREE.Vector3(-0.5, 0.75, 0.9).applyQuaternion(camera.quaternion).normalize(), N = 2, FACES = 6;
    const data = new Float32Array(N * N * N * FACES * 4);
    for (let f = 0; f < FACES; f++) {
      const n = new THREE.Vector3().setComponent(f >> 1, f % 2 ? -1 : 1), e = gain * (0.55 + 0.45 * Math.max(n.dot(key), -0.6));
      for (let i = 0; i < N * N * N; i++) data.set([e * 1.02, e, e * 0.97, 1], (f * N * N * N + i) * 4);
    }
    const probe = new THREE.Data3DTexture(data, N, N, N * FACES);
    Object.assign(probe, { type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
    characterGroup.traverse((o) => {
      const u = o.material?.uniforms;
      if (u?.tProbe) { u.tProbe = { value: probe }; u.probeN = { value: new THREE.Vector3(N, N, N) }; }
    });
  }

  window.__renderLoad = () => {
    const count = () => { renderer.info.reset(); renderer.render(scene, camera); return { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }; };
    renderer.info.autoReset = false;
    const all = count();
    const hidden = [];
    for (const o of scene.children) if (o !== characterGroup && !o.isLight && o.visible) { o.visible = false; hidden.push(o); }
    const character = count();
    for (const o of hidden) o.visible = true;
    renderer.info.autoReset = true;
    return { all, character };
  };

  window.__museFps = (ms = 3000) => new Promise((resolve) => {
    let n = 0;
    const t0 = performance.now();
    const tick = () => {
      n++;
      if (performance.now() - t0 < ms) requestAnimationFrame(tick);
      else resolve(n * 1000 / (performance.now() - t0));
    };
    requestAnimationFrame(tick);
  });

  window.__museLife = ctx.life;
  const brought = new Map();   // shelf slot → the find on it
  window.__museBring = ({ shape, slot: asked, lines = [] }) => {
    const { room, director } = ctx.get();
    const from = Object.entries(cfg.room.roles.places).find(([, p]) => p.stand?.includes('out'))?.[0];
    if (!room.keepsakes || !room.find || !from) return null;
    const slot = asked ?? easiestSlot(cfg, room.keepsakes, cfg.behavior.outings.carry.slot);
    const brang = bringFind({ packs: cfg, room, director, camera, from, slot, shape, lines });
    if (!brang) return null;
    room.keepsakes.empty(slot);
    brought.get(slot)?.remove();
    brought.set(slot, brang.prop);
    return brang.info;
  };

  window.__museParcel = ({ icon, photo, lines = {}, wait = 60, slot: asked }) => {
    const { room, director, home } = ctx.get();
    const from = Object.entries(cfg.room.roles.places).find(([, p]) => p.stand?.includes('out'))?.[0];
    if (!room.keepsakes || !room.parcel || !from) return null;
    const { carry } = cfg.behavior.parcels, slot = asked ?? easiestSlot(cfg, room.keepsakes, carry.slot);
    const plan = planParcel({ packs: cfg, room, eye: home.position, from, slot, carry, outside: director.outside });
    const it = plan && bringParcel({ packs: cfg, room, director, from, slot, item: photo ? { photo } : { icon }, plan, lines, wait, carry });
    if (it) room.keepsakes.empty(slot);
    return it && { spot: plan.spot, shelf: { place: plan.stand.place, back: plan.stand.back, side: plan.stand.side, near: plan.near } };
  };
  window.__museParcel.open = () => ctx.get().director.openParcel();
  window.__museParcel.waits = () => ctx.get().director.parcelWaits;
  window.__museParcel.state = () => ctx.get().deliveries?.state() ?? null;

  window.__museOuting = {
    /** Lays these keys on the pack's "outings", to make a walk short or settle what it brings; "minutes" also holds for bad weather. */
    set(patch) {
      Object.assign(cfg.behavior.outings, patch);
      if ('minutes' in patch) delete cfg.behavior.outings.short;
    },
    returning: () => ctx.get().walks?.returning ?? false,
    /** { slot, find, cards } by id, or null without a shelf. */
    shelf: () => ctx.get().shelf?.state() ?? null,
  };

  Object.defineProperty(window, '__museBirds', { get: () => ctx.get().birds });

  window.__museSky = {
    ...ctx.sky,
    /** What the room shows now: { season, shares, decorations, particles: { rain, snow } }. */
    room: () => ctx.get().room.skyState?.() ?? null,
    /** Holds the rain and snow at a time in seconds (null lets them fall again). */
    hold: (t) => ctx.get().room.holdSky?.(t),
    /** Shows or hides the rain and snow alone (the weather's light kept). */
    particles: (on) => ctx.get().room.showFall?.(on),
  };

  window.__still = () => { ctx.get().director.freeze(); ctx.get().room.holdSky?.(0); };

  window.__museMotion = {
    state: () => {
      const d = ctx.get().director;
      return { walking: d.walking, action: d.action, gesture: d.gesture, layer: d.layer, activity: d.activity, frozen: d.frozen, errand: d.errand, segment: d.segment, door: d.doorStage, bed: d.bedStage, running: d.running, away: d.away, shown: characterGroup.visible, looking: d.looking,
        bubble: document.getElementById('bubble').classList.contains('on') ? document.getElementById('bubble').textContent : null };
    },
    get events() { return ctx.get().director.events; },
    /** { step, left, steam } of the meal (step: null while no food is out), or null in a room without one. */
    meal: () => {
      const { room, mealStep } = ctx.get();
      return room.meal ? { step: mealStep, left: room.meal.left(), steam: room.meal.steaming() } : null;
    },
    /** { clip, stage, marks } of the prop held through the activity, or null. */
    linger: () => ctx.get().director.linger,
    play: (name) => ctx.get().director.play(name),
    playOver: (name) => ctx.get().director.playOver(name),
    mainAction: () => ctx.get().director.mainAction,
    errand: (name) => ctx.get().director.runErrand(name),
    /** A clip's length in seconds, 0 for a loop. */
    clipLength: (name) => { const c = ctx.get().behavior.motion.clips[name]; return c.loop ? 0 : c.length; },
    /** Holds the rig at these channel values (range-of-motion checks); __still() or thaw() ends it. */
    pose: (ch) => { ctx.get().director.freeze(); ctx.get().director.pose(ch); },
    /** Stops the motion where the character is (an errand's place too) and poses it; paused(false) goes on. */
    poseHere: (ch) => { const d = ctx.get().director; d.paused = true; d.pose(ch); },
    paused: (on) => { ctx.get().director.paused = on; },
    /**
     * World boxes of the room props, the hold of the slot each is bound to, and the character's hand
     * anchors: { props: { name: { box, hold, slot } }, hands: { k: [x, y, z] }, reach: { slot: m }, bound: { slot: prop } }.
     */
    props: () => {
      const { room, character, director, props } = ctx.get();
      const ch = director.channels;
      const bound = props.bound();
      const slotOf = Object.fromEntries(Object.entries(bound).map(([s, p]) => [p, s]));
      const out = {};
      for (const [name, p] of Object.entries(room.props ?? {})) {
        const b = new THREE.Box3().setFromObject(p.object);
        out[name] = { box: [b.min.toArray(), b.max.toArray()], slot: slotOf[name] ?? null, hold: +(slotOf[name] ? ch[`${slotOf[name]}.hold`] ?? 0 : 0).toFixed(3),
          at: p.object.position.toArray(), rest: p.rest.position.toArray() };
      }
      const hands = Object.fromEntries(Object.entries(cfg.character.rig.hands ?? {})
        .map(([k, h]) => [k, character.anchors[h.anchor].getWorldPosition(new THREE.Vector3()).toArray()]));
      return { props: out, hands, reach: props.reach(), grips: props.grips(), bound };
    },
    /**
     * Vertices of the props (every `step`-th) inside the character's body, taken as the ellipsoid in its
     * body mesh's box shrunk by `shrink`, and inside room parts ("Node" or "Node/Material"), each the world
     * boxes of its meshes 1 cm smaller: { hits: { prop: { body, [part]: count } }, boxes: { part: [[min, max]] } }.
     */
    propHits: (parts = [], step = 3, shrink = 0.92) => {
      const { room, character } = ctx.get();
      const { half, mesh, from } = trunk(character, shrink);
      scene.updateMatrixWorld(true);
      const inv = mesh.matrixWorld.clone().invert();
      const boxes = parts.map((spec) => {
        const [node, mat] = spec.split('/');
        const n = partOf(room, node);
        const bs = [];
        n.traverse((o) => { if (o.isMesh && o.visible && (!mat || [o.material].flat()[0].name === mat)) bs.push(new THREE.Box3().setFromObject(o).expandByScalar(-0.01)); });
        return [spec, bs];
      });
      const out = {};
      const v = new THREE.Vector3(), l = new THREE.Vector3();
      for (const [name, p] of Object.entries(room.props ?? {})) {
        const r = { body: 0 };
        for (const [spec] of boxes) r[spec] = 0;
        p.object.traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += step) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            from(l.copy(v).applyMatrix4(inv)).divide(half);
            if (l.lengthSq() < 1) r.body++;
            for (const [spec, bs] of boxes) if (bs.some((b) => b.containsPoint(v))) r[spec]++;
          }
        });
        out[name] = r;
      }
      return { hits: out, boxes: Object.fromEntries(boxes.map(([k, bs]) => [k, bs.map((b) => [b.min.toArray(), b.max.toArray()])])) };
    },
    /**
     * Metres from a room prop's lowest point down to the room under it (props left out), at rest: 0 on
     * a surface, more in the air, null with nothing under it; and what it stands on.
     */
    restGap: (name) => {
      const { room } = ctx.get();
      const p = room.props[name];
      // what an activity puts out (a meal, a blanket) is not there when the prop is at rest
      const was = room.setState([]);
      scene.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(p.object);
      const own = new Set();
      for (const q of Object.values(room.props)) q.object.traverse((o) => own.add(o));
      const targets = [];
      room.root.traverseVisible((o) => { if (o.isMesh && !own.has(o)) targets.push(o); });
      const c = b.getCenter(new THREE.Vector3());
      let best = null;
      // under the middle and under four points toward the corners: the highest surface counts
      for (const [fx, fz] of [[0, 0], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
        const from = new THREE.Vector3(c.x + fx * (b.max.x - b.min.x), b.min.y + 0.03, c.z + fz * (b.max.z - b.min.z));
        const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0), 0, 3).intersectObjects(targets, false)[0];
        if (hit && (!best || hit.point.y > best.y)) best = { y: hit.point.y, on: hit.object.name };
      }
      room.setState(was ?? []);                                 // the drawn-in-code rooms do not say what it was
      return best && { gap: +(b.min.y - best.y).toFixed(3), on: best.on };
    },
    /** Each hand's point now, in the frame of a place (right, up, forward: see room.frameOf). */
    handsIn: (place, kind) => {
      const { room, props } = ctx.get();
      const f = room.frameOf(place, kind);
      const yaw = THREE.MathUtils.degToRad(f.yawDeg);
      const fwd = [Math.sin(yaw), Math.cos(yaw)], right = [-fwd[1], fwd[0]];
      return Object.fromEntries(Object.entries(props.handsNow()).map(([k, p]) => {
        const up = kind === 'stand' ? cfg.room.walk.up?.[place] ?? 0 : 0;
        const d = [p[0] - f.origin[0], p[1] - f.origin[1] - up, p[2] - f.origin[2]];
        return [k, [d[0] * right[0] + d[2] * right[1], d[1], d[0] * fwd[0] + d[2] * fwd[1]].map((x) => +x.toFixed(3))];
      }));
    },
    /** The highest surface under a point, from below `top`: { y, on } or null. Of the props only what is stood on counts. */
    surfaceAt: (x, z, top = 2.5) => {
      const { room } = ctx.get();
      scene.updateMatrixWorld(true);
      const own = new Set();
      for (const q of Object.values(room.props)) q.object.traverse((o) => own.add(o));
      const targets = [];
      room.root.traverseVisible((o) => { if (o.isMesh && !own.has(o)) targets.push(o); });
      const stools = new Map();
      for (const [id, q] of Object.entries(room.props)) {
        if (cfg.room.props?.[id]?.under) q.object.traverseVisible((o) => { if (o.isMesh) { stools.set(o, `Prop_${id}`); targets.push(o); } });
      }
      const hit = new THREE.Raycaster(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0), 0, top + 1).intersectObjects(targets, false)[0];
      return hit ? { y: +hit.point.y.toFixed(3), on: stools.get(hit.object) ?? hit.object.name } : null;
    },
    /** Vertices of each named room part inside the character's body (its body mesh's box, shrunk, as an ellipsoid). */
    bodyHits: (parts = [], shrink = 0.92) => {
      const { room, character } = ctx.get();
      scene.updateMatrixWorld(true);
      const { half, mesh, from } = trunk(character, shrink);
      const inv = mesh.matrixWorld.clone().invert();
      const out = {};
      const v = new THREE.Vector3();
      for (const name of parts) {
        let n = 0;
        partOf(room, name).traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            from(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)).divide(half);
            if (v.lengthSq() < 1) n++;
          }
        });
        out[name] = n;
      }
      return out;
    },
    /** How deep (m) each named room part reaches into the character's trunk: 0 when none of it does. */
    bodyDepth: (parts = []) => {
      const { room, character } = ctx.get();
      scene.updateMatrixWorld(true);
      const { half, mesh, from } = trunk(character, 1, true);
      const toBody = mesh.matrixWorld.clone().invert(), size = mesh.matrixWorld.getMaxScaleOnAxis();
      const v = new THREE.Vector3(), u = new THREE.Vector3(), m = new THREE.Matrix4(), out = {};
      for (const name of parts) {
        let deep = 0;
        partOf(room, name).traverse((o) => {
          if (!o.isMesh) return;
          m.multiplyMatrices(toBody, o.matrixWorld);
          const pos = o.geometry.attributes.position, own = !within(o, room.root) && surfacePoints(o.geometry, 0.06);
          for (let i = 0; i < (own ? own.length : pos.count); i++) {
            const r = u.copy(from((own ? v.copy(own[i]) : v.fromBufferAttribute(pos, i)).applyMatrix4(m))).divide(half).length();
            if (r < 1) deep = Math.max(deep, r > 1e-6 ? v.length() * (1 / r - 1) : Math.min(half.x, half.y, half.z));
          }
        });
        out[name] = +(deep * size).toFixed(3);
      }
      return out;
    },
    /**
     * How deep (m) a loose thing of the scene (a parcel) reaches into the skin of the character's trunk, which is
     * measured all round at every height; negative: the gap left. `parts`: its nodes to go by, all without it.
     */
    skinDepth: (name, parts = null) => {
      const { character } = ctx.get(), thing = scene.getObjectByName(name);
      scene.updateMatrixWorld(true);
      const { mesh, half, from } = trunk(character, 1), ROUND = 48, UP = 40, v = new THREE.Vector3(), m = new THREE.Matrix4();
      const at = (p) => [Math.floor((Math.atan2(p.x, p.z) / (2 * Math.PI) + 1) * ROUND) % ROUND, Math.floor((p.y / half.y + 1) / 2 * UP)];
      skin ??= (() => {
        const out = new Float32Array(ROUND * UP), body = character.root.getObjectByName(cfg.character.names.body);
        const mid = new THREE.Vector3().sub(from(new THREE.Vector3(1e3, 0, 0)).sub(new THREE.Vector3(1e3, 0, 0))).negate();
        for (const o of body.isMesh ? [body] : body.children.filter((q) => q.isMesh)) {
          const { _skin, position } = o.geometry.attributes;
          for (let i = 0; i < position.count; i++) {
            if (_skin && _skin.getZ(i) >= 128) continue;
            const [a, h] = at(v.fromBufferAttribute(position, i).add(mid));
            if (h >= 0 && h < UP) out[h * ROUND + a] = Math.max(out[h * ROUND + a], Math.hypot(v.x, v.z));
          }
        }
        return out;
      })();
      const size = mesh.matrixWorld.getMaxScaleOnAxis(), inv = mesh.matrixWorld.clone().invert();
      let deep = -Infinity;
      thing.traverse((o) => {
        if (!o.isMesh || (parts && !parts.includes(o.name))) return;
        m.multiplyMatrices(inv, o.matrixWorld);
        for (const q of surfacePoints(o.geometry, 0.03)) {
          const p = from(v.copy(q).applyMatrix4(m)), [a, h] = at(p);
          if (h >= 0 && h < UP) deep = Math.max(deep, skin[h * ROUND + a] - Math.hypot(p.x, p.z));
        }
      });
      return +(deep * size).toFixed(3);
    },
    /** How deep (m) things of the room reach into a box laid round the named nodes of a loose thing: { mesh: m }. */
    roomDepth: (name, parts) => {
      const { room } = ctx.get(), thing = scene.getObjectByName(name), v = new THREE.Vector3(), box = new THREE.Box3(), m = new THREE.Matrix4();
      scene.updateMatrixWorld(true);
      const inv = thing.matrixWorld.clone().invert();
      thing.traverse((o) => { if (o.isMesh && parts.includes(o.name)) for (const q of surfacePoints(o.geometry, 1)) box.expandByPoint(v.copy(q).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld))); });
      const world = box.clone().applyMatrix4(thing.matrixWorld), t = [0, 1, 2].map(() => new THREE.Vector3()), tri = new THREE.Triangle(...t), out = {}, less = new THREE.Box3();
      room.root.traverseVisible((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.material?.visible === false) return;
        o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
        if (!less.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).intersectsBox(world)) return;
        m.multiplyMatrices(inv, o.matrixWorld);
        const pos = o.geometry.attributes.position, index = o.geometry.index;
        let deep = 0;
        for (let i = 0; i + 2 < (index?.count ?? pos.count); i += 3) {
          t.forEach((p, j) => p.fromBufferAttribute(pos, index ? index.getX(i + j) : i + j).applyMatrix4(m));
          while (deep < 0.1 && less.copy(box).expandByScalar(-deep - 0.01).intersectsTriangle(tri)) deep += 0.01;
        }
        if (deep) out[o.name || o.parent?.name] = +deep.toFixed(2);
      });
      return out;
    },
    /** How many edges of a room part, `above` m and up, pass through a face of the other named parts. */
    cuts: (name, parts = [], above = 0.3) => {
      const { room } = ctx.get();
      scene.updateMatrixWorld(true);
      const targets = parts.map((n) => partOf(room, n));
      const ray = new THREE.Raycaster(), ends = [new THREE.Vector3(), new THREE.Vector3()], dir = new THREE.Vector3();
      let n = 0;
      partOf(room, name).traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        const pos = o.geometry.attributes.position, index = o.geometry.index;
        for (let i = 0; i + 2 < (index?.count ?? pos.count); i += 3) {
          for (let e = 0; e < 3; e++) {
            ends.forEach((v, k) => { const j = i + ((e + k) % 3); v.fromBufferAttribute(pos, index ? index.getX(j) : j).applyMatrix4(o.matrixWorld); });
            if (ends[0].y < above && ends[1].y < above) continue;
            const len = dir.subVectors(ends[1], ends[0]).length();
            if (len < 1e-6) continue;
            ray.set(ends[0], dir.divideScalar(len));
            ray.far = len;
            if (ray.intersectObjects(targets, true).length) n++;
          }
        }
      });
      return n;
    },
    /** Floor distance (m) from the character's placed point to each named room part's mesh boxes below `below` m. */
    clearance: (parts = [], below = 0.6) => {
      const { room } = ctx.get();
      scene.updateMatrixWorld(true);
      const p = characterGroup.position;
      const out = {};
      for (const name of parts) {
        let d = Infinity;
        partOf(room, name).traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          const b = new THREE.Box3().setFromObject(o);
          if (b.min.y > below) return;
          d = Math.min(d, Math.hypot(Math.max(b.min.x - p.x, 0, p.x - b.max.x), Math.max(b.min.z - p.z, 0, p.z - b.max.z)));
        });
        out[name] = +d.toFixed(3);
      }
      return out;
    },
    pet() { return ctx.get().director.pet(); },
    tap: (x, y) => ctx.tap(x, y),
    /** What a tap at (x, y) would hit, without reacting. */
    hitAt: (x, y) => { const h = ctx.hit(x, y); return h && { kind: h.kind, id: h.id }; },
    /** Trigger a room-target reaction by its pack id, without a geometric hit test. */
    tapTarget: (id) => { const { director } = ctx.get(); director.react({ kind: 'target', id, point: new THREE.Vector3() }); },
    /** The world box of a named room, character or scene node: [min, max]. */
    boxOf: (name) => {
      const { room, character } = ctx.get();
      const o = room.root.getObjectByName(name) ?? character.root.getObjectByName(name) ?? scene.getObjectByName(name);
      const b = new THREE.Box3().setFromObject(o);
      return [b.min.toArray(), b.max.toArray()];
    },
    /** Where the middle of a named room or character node is on screen, in CSS px. */
    screenOf: (name) => {
      const { room, character } = ctx.get();
      const o = room.root.getObjectByName(name) ?? character.root.getObjectByName(name) ?? scene.getObjectByName(name);
      const v = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(camera);
      return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight];
    },
    /** The rectangle of the window that a named node's vertices take up: [left, top, right, bottom]. */
    rectOf: (name) => {
      const { room, character } = ctx.get();
      const o = room.root.getObjectByName(name) ?? character.root.getObjectByName(name) ?? scene.getObjectByName(name);
      const v = new THREE.Vector3(), seen = new THREE.Box2();
      o.updateWorldMatrix(true, true);
      o.traverseVisible((m) => {
        const at = m.geometry?.attributes.position;
        for (let i = 0; i < (at?.count ?? 0); i++) {
          v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld).project(camera);
          seen.expandByPoint({ x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight });
        }
      });
      return [seen.min.x, seen.min.y, seen.max.x, seen.max.y];
    },
    quiet: (on) => { ctx.get().director.quiet = on; },
    thaw: () => ctx.get().director.thaw(),
    finishWalk: () => ctx.get().director.finishWalk(),
    /** Runs the motion `seconds` ahead in steps of dt without drawing (counting events). */
    simulate: (seconds, dt = 1 / 30) => { const d = ctx.get().director; for (let t = 0; t < seconds; t += dt) d.update(dt); },
    /** Like simulate, recording each step: placed and root positions, root scale, channels, the turn of each arm. */
    trace: (seconds, dt = 1 / 30) => {
      const { director: d, character: c } = ctx.get();
      const out = [];
      const p = new THREE.Vector3(), r = new THREE.Vector3(), s = new THREE.Vector3();
      const { armL, armR, elbowL, elbowR } = c.pack.rig.parts;
      const [arms, elbows] = [[armL, armR], [elbowL, elbowR]].map((pair) => pair.filter(Boolean).map((a) => c.root.getObjectByName(a.node)));
      const legs = c.pack.rig.walk.legs.map((l) => c.root.getObjectByName(c.pack.rig.parts[l.split('.')[0]].node));
      // rad from facing its place, as the scene has each swivel
      const swivels = Object.entries(ctx.get().room.swivels ?? {});
      const chairs = () => Object.fromEntries(swivels.map(([place, S]) => {
        const q = S.node.quaternion.clone().multiply(S.rest.clone().invert());
        const a = 2 * Math.atan2(q.y, q.w) + S.drawn;
        return [place, Math.atan2(Math.sin(a), Math.cos(a))];
      }));
      for (let t = 0; t < seconds; t += dt) {
        d.update(dt);
        characterGroup.getWorldPosition(p);
        c.root.updateWorldMatrix(true, false);
        c.root.matrixWorld.decompose(r, new THREE.Quaternion(), s);
        out.push({ p: p.toArray(), r: r.toArray(), s: s.toArray(), walking: d.walking, seg: d.segment, ch: { ...d.channels }, arms: arms.map((n) => n.quaternion.toArray()),
          elbows: elbows.map((n) => n.quaternion.toArray()),
          toes: legs.map((n) => { n.updateWorldMatrix(true, false); return n.localToWorld(new THREE.Vector3(0, -0.2, 0.1)).toArray(); }), yaw: new THREE.Euler().setFromQuaternion(characterGroup.quaternion, 'YXZ').y, chairs: chairs() });
      }
      return out;
    },
  };
}
