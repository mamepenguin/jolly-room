// The core's wiring: renderer, camera, input, clock, loading, placing the character and running its
// idle motion. Everything about one Muse (character, room, behaviour, framing, names on screen)
// comes from the instance file and the packs it names (see ARCHITECTURE.md).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadConfig, packFile } from './config.js';
import { loadModule } from './modules.js';
import { fitBox, applyOffset } from './framing.js';
import { makeRig } from './rig.js';
import { makeDirector, checkMotion, seededRandom } from './director.js';
import { makeProps, checkProps, propChannels } from './props.js';
import { listenTaps, listenPet, makeHitTest, makeBubble } from './interact.js';
import { makeAudio } from './audio.js';
import { makeMoodSystem } from './mood.js';
import { checkInteractions, resolveActions, collectRunnableActivities, makeActionQueue } from './actions.js';
import { checkAutonomy, makeAutonomy, makeEventLog } from './autonomy.js';
import { makeClock, WEEKDAY_JA } from './clock.js';
import { holds, checkCondition } from './rules.js';
import { makeLife, checkDay, dayInfo, clockText } from './life.js';
import { makeWeather, holdWeather, checkClimate, KINDS, SEASONS } from './weather.js';
import { makeRealWeather } from './real-weather.js';
import { leftAt, makeServing } from './meal.js';
import { makeMemories, checkMemories } from './memory.js';
import { makeKeepsakeItems, checkKeepsakeItems } from './keepsake.js';
import { resolveRoles } from './roles.js';
import { installHooks } from './hooks.js';
import { makeMeter } from './meter.js';
import { filesLine, keepNow, loadModel } from './kept.js';

const DRACO_DECODER = new URL('../../vendor/three/examples/jsm/libs/draco/gltf/', import.meta.url).href;
const params = new URLSearchParams(location.search);
// ?instance=<name> picks instances/<name>.json over the page's <meta name="muse-instance">
const INSTANCE = params.get('instance') ?? document.querySelector('meta[name="muse-instance"]')?.content;
// ?acc=Sunglasses,Headphones|none overrides the pack's accessory rules (for screenshots)
const ACC_OVERRIDE = params.get('acc');
// ?frame=room|places|here (or A|B|C) overrides the instance's overview framing
const FRAME_PARAM = { A: 'room', B: 'places', C: 'here' }[params.get('frame')] ?? params.get('frame');
// ?date=YYYY-MM-DD plans that day instead of today; ?at=HH:MM shows that time of it (tests, sheets)
const DATE_PARAM = params.get('date')?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
const AT_PARAM = params.get('at')?.match(/^(\d{2}):(\d{2})$/);
// ?weather= and ?season= hold one for previews; anything else stops the load, so that a typo
// does not pass for the date's own weather
const WEATHER_PARAM = params.get('weather');
const SEASON_PARAM = params.get('season');

function failed(err) {
  window.__museStatus = 'failed';
  console.error('[room] load failed:', err);
  window.__museBoot?.fail(err?.message ?? err);
}

// after loading: the page has drawn a state, so a later failure must say so rather than freeze
function brokeAfterLoad(err) {
  window.__museStatus = 'failed';
  console.error('[room] update failed:', err);
  window.__museBoot?.error(err?.message ?? err);
}

window.__museStatus = 'loading';
const meter = makeMeter({
  over: document.getElementById('time-display'),
  measure: (done) => room?.parts?.start(done),
  more: () => { const { width, height } = renderer.domElement; return [`画素 ${width}×${height}（${Math.round((room?.pace?.share ?? 1) * 100)}%）、三角形 ${Math.round((postfx?.drawn?.() ?? 0) / 1e4)}万`, ...(room?.redone().slice(0, 2).some(Boolean) ? [`光の作り直し ${room.redone()[0]}回、画像の渡し直し ${room.redone()[1]}枚`, `画像の渡し方 ${room.redone()[2]}`] : []), ...(room?.kept ? [room.kept()] : []), filesLine()]; },
});
let cfg;
try {
  cfg = await loadConfig(INSTANCE);
} catch (err) {
  failed(err);
  throw err;
}
const { instance: I, character: CP, room: RP, behavior: PACK_BP, memory: MP } = cfg;
let BP = PACK_BP;
let roles;
const clockAt = makeClock(I.timeZone);
let life;
let weather = null;
let baseWeather = null;
let activeWeather = null;
const skyOverride = { season: SEASON_PARAM, kind: WEATHER_PARAM };
const syncActiveWeather = () => { activeWeather = baseWeather ? holdWeather(baseWeather, skyOverride) : null; };
const audio = makeAudio();
// true when realWeather.lat/lon is set but fetch failed: show "疑似天気" in the weather chip
let usePseudoFallback = false;
// the forecast, asked for while the room loads; until it is settled the clock and the plan stay off the screen, as the plan follows from it
let realWeather = null;
let weatherOpen = false;
try {
  if (WEATHER_PARAM !== null && !KINDS.includes(WEATHER_PARAM)) throw new Error(`?weather= is one of ${KINDS.join(', ')}`);
  if (SEASON_PARAM !== null && !SEASONS.includes(SEASON_PARAM)) throw new Error(`?season= is one of ${SEASONS.join(', ')}`);
  if (I.climate) {
    checkClimate(I.climate);
    if (I.realWeather?.lat != null && I.realWeather?.lon != null) {
      weatherOpen = true;
      realWeather = makeRealWeather(I).then((forecast) => {
        if (forecast) baseWeather = forecast; else usePseudoFallback = true;
        weatherOpen = false;
        syncActiveWeather();
        life.reset();
        update();
      });
    }
    baseWeather = makeWeather(I.climate);
    syncActiveWeather();
    weather = {
      season: (date) => activeWeather.season(date),
      day: (date) => activeWeather.day(date),
      at: (date, minute) => activeWeather.at(date, minute),
    };
  } else if (WEATHER_PARAM !== null || SEASON_PARAM !== null) throw new Error('?weather= and ?season= need the instance\'s climate');
  checkDay(BP);
  roles = resolveRoles({ behavior: BP, room: RP, character: CP });
  // the rest of the core reads errands with their place found
  BP = { ...BP, motion: { ...BP.motion, errands: roles.errands } };
  life = makeLife(BP, weather, roles.ways);
  if (MP) {
    if (!BP.memories) throw new Error(`memory pack ${MP.id}: behaviour pack ${BP.id} has no "memories" to recall them`);
    if (!RP.photos) throw new Error(`memory pack ${MP.id}: room pack ${RP.id} has no "photos" to hang them`);
    checkMemories(MP, { ids: BP.activities.map((a) => a.id), needs: life.needNames, gestures: Object.keys(BP.memories.gestures ?? {}) });
    checkKeepsakeItems(MP, { ids: BP.activities.map((a) => a.id), needs: life.needNames, gestures: Object.keys(BP.memories.gestures ?? {}) });
  }
} catch (err) {
  failed(err);
  throw err;
}
document.title = I.title;
document.getElementById('btn-closer').textContent = I.ui.closer;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.insertBefore(renderer.domElement, document.getElementById('ui-top'));
let postfx = null;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(I.camera.fov, window.innerWidth / window.innerHeight, 0.1, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = I.camera.damping;
controls.minDistance = I.camera.minDistance;
controls.maxDistance = I.camera.maxDistance;
controls.maxPolarAngle = THREE.MathUtils.degToRad(I.camera.maxPolarDeg);

const characterGroup = new THREE.Group();
characterGroup.scale.setScalar(I.characterScale);
scene.add(characterGroup);

// Core character lighting (works in any room): gentle front face fill + soft fur rim light
// so characters stay expressive and readable in backlight or night scenes without washing out the room.
const charFillLight = new THREE.PointLight(0xfff1e0, 0.2, 1.7, 2.2);
const charRimLight = new THREE.PointLight(0xdcebff, 0.15, 1.35, 2.4);
scene.add(charFillLight, charRimLight);

// Core character contact shadow: follows the character and snaps softly onto whatever floor/seat sits under it.
const charShadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(20,14,12,0.52)');
  grad.addColorStop(0.55, 'rgba(20,14,12,0.22)');
  grad.addColorStop(1, 'rgba(20,14,12,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const charShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(0.92, 0.82),
  new THREE.MeshBasicMaterial({
    map: charShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  }),
);
charShadow.rotation.x = -Math.PI / 2;
charShadow.renderOrder = 1;
charShadow.visible = false;
scene.add(charShadow);
const charShadowRay = new THREE.Raycaster();
const charShadowOrigin = new THREE.Vector3();
const charShadowDown = new THREE.Vector3(0, -1, 0);
const charFwdTmp = new THREE.Vector3();
const charUpTmp = new THREE.Vector3(0, 1, 0);
const charLookTmp = new THREE.Vector3();
const charRightTmp = new THREE.Vector3();
const charCamProbe = new THREE.Raycaster();
const charCamDir = new THREE.Vector3();
function updateCharacterPresentation() {
  // a room with its own light also lights the character and grounds it
  if (!character || !room || room.lighting || !characterGroup.visible || director?.away) {
    charShadow.visible = false;
    charFillLight.intensity = 0;
    charRimLight.intensity = 0;
    return;
  }
  if (RP.stage) {
    // Stage room packs bring photograph-matched lighting; keep only the grounded contact shadow.
    charFillLight.intensity = 0;
    charRimLight.intensity = 0;
  }
  const poseKind = character.poseState?.kind ?? 'stand';
  const lookNow = lastLookName ?? room.lookForHour(effectiveHour());
  const isNight = lookNow === 'night';
  const isEvening = lookNow === 'evening';

  if (!RP.stage) {
    // Position fill close in front-above the face and rim close overhead-back so nearby walls never get hot spots
    charFwdTmp.set(0, 0, 1).applyQuaternion(characterGroup.quaternion).normalize();
    charRightTmp.crossVectors(charUpTmp, charFwdTmp).normalize();
    characterGroup.getWorldPosition(charLookTmp);
    const faceY = poseKind === 'lie' ? charLookTmp.y + 0.35 : charLookTmp.y + 0.46;
    charFillLight.position.set(
      charLookTmp.x + charFwdTmp.x * 0.72 + charRightTmp.x * 0.25,
      faceY + 0.30,
      charLookTmp.z + charFwdTmp.z * 0.72 + charRightTmp.z * 0.25,
    );
    charFillLight.intensity = isNight ? 0.62 : isEvening ? 0.38 : 0.18;
    charRimLight.position.set(
      charLookTmp.x - charFwdTmp.x * 0.42 - charRightTmp.x * 0.30,
      faceY + 0.85,
      charLookTmp.z - charFwdTmp.z * 0.42 - charRightTmp.z * 0.30,
    );
    charRimLight.intensity = isNight ? 0.35 : isEvening ? 0.22 : 0.12;
  } else {
    characterGroup.getWorldPosition(charLookTmp);
  }

  if (RP.stage) {
    // Stage backdrop draws behind depthTest:false shadow so contact occlusion always grounds seat, lie, and stand poses.
    // charLookTmp.y sits at the rig pivot well above the feet/cushion, so snap directly to the stage surface height.
    charShadow.renderOrder = -5;
    charShadow.material.depthTest = false;
    const isLie = poseKind === 'lie';
    const isStand = poseKind === 'stand';
    const floorY = RP.stage.floorY ?? -0.42;
    const standY = RP.walk?.floorY ?? floorY;
    const shadowY = isStand ? standY + 0.01 : isLie ? (RP.places?.bed?.at?.[1] ?? floorY) + 0.02 : (RP.places?.cushion?.at?.[1] ?? floorY) - 0.04;
    const sx = isLie ? 1.65 : isStand ? 0.92 : 1.25;
    const sy = isLie ? 0.95 : isStand ? 0.56 : 0.85;
    charShadow.position.set(charLookTmp.x, shadowY, charLookTmp.z);
    charShadow.scale.set(sx, sy, 1);
    charShadow.material.opacity = isNight ? 0.96 : isEvening ? 0.90 : 0.82;
    charShadow.visible = true;
    return;
  }

  // Contact shadow onto the nearest visible room mesh beneath the character
  if (poseKind === 'lie') {
    charShadow.visible = false;
    return;
  }
  charShadowOrigin.set(charLookTmp.x, charLookTmp.y + 0.25, charLookTmp.z);
  charShadowRay.camera = camera;
  charShadowRay.set(charShadowOrigin, charShadowDown);
  charShadowRay.far = 1.6;
  const hits = charShadowRay.intersectObject(room.root, true);
  let surface = null;
  for (const h of hits) {
    let vis = true;
    for (let o = h.object; o; o = o.parent) if (!o.visible) { vis = false; break; }
    if (!vis) continue;
    surface = h.point.y;
    break;
  }
  if (surface !== null) {
    const gap = Math.max(0, charLookTmp.y - surface);
    charShadow.position.set(charLookTmp.x, surface + 0.008, charLookTmp.z);
    const s = 1 + Math.min(0.35, gap * 0.35);
    charShadow.scale.set(s, s, 1);
    charShadow.material.opacity = Math.max(0.18, (isNight ? 0.5 : 0.72) * (1 - Math.min(0.65, gap * 0.6)));
    charShadow.visible = true;
  } else {
    charShadow.visible = false;
  }
}

let room = null;
let character = null;
let previewMinute = AT_PARAM ? Number(AT_PARAM[1]) * 60 + Number(AT_PARAM[2]) : null;
let home = null;           // { kind, position, target, offset } of the current home view
let rig = null;
let director = null;
let props = null;
let placedAct = null;     // the activity whose place the character is at or walking to
let hitTestRef = null;
let logPanelEl = null;
let renderLogPanelFn = null;
// ?seed=N replays the same random motions (tests)
const random = params.get('seed') ? seededRandom(Number(params.get('seed'))) : Math.random;
// the memories and autonomy draw apart, so that the rest of a seeded run is the same with and without them
const memoryRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 1) : Math.random;
const autonomyRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 2) : Math.random;
const memories = MP ? makeMemories(MP) : null;
const keepsakeItems = MP ? makeKeepsakeItems(MP) : null;
let renderMoodUIFn = null;
const serving = RP.meal ? makeServing(RP.meal.order) : null;
let mealStep = null;
const moodSystem = makeMoodSystem(BP.moods ?? null, { onChange: () => renderMoodUIFn?.() });
let renderActionQueueFn = null;
let closeActionMenuFn = null;
let openActionMenuFn = null;
let chooseActionFn = null;
let finishUserActionFn = null;
let currentMenuItems = [];
let userAction = null; // { item, act, endsAt }
let autoAction = null; // { choice, act, endsAt }
let lastAutoKey = null;
const actionQueue = makeActionQueue({ max: 3, onChange: () => renderActionQueueFn?.() });
const isAsleepAct = (act) => Boolean(act && (act.id === 'sleep' || act.way === 'nap'));
const minuteOfHHMM = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const isMustAt = (minute) => Boolean(BP.day?.must?.some((m) => {
  const from = minuteOfHHMM(m.window[0]), to = minuteOfHHMM(m.window[1]);
  return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
}));
const eventLog = makeEventLog({
  max: 30,
  namespace: I.name ?? 'muse',
  storage: DATE_PARAM ? null : (() => { try { return window.localStorage; } catch { return null; } })(),
  dateKey: () => today().key,
});
let autonomySystem = null;
let startAutoPickFn = null;
const liveActNow = () => userAction?.act ?? autoAction?.act ?? placedAct ?? currentAct();
let wasProtected = false;
const isProtectedAct = (act, minute) => Boolean(
  isMustAt(minute) ||
  act?.away ||
  (BP.autonomy?.protected ?? []).includes(act?.id),
);
let suppressPointerId = null;
const clearUserActionForPreview = () => {
  autoAction = null;
  autonomySystem?.scheduleNext();
  if (!userAction && !actionQueue.list().length) return;
  userAction = null;
  actionQueue.clear();
  renderActionQueueFn?.();
};
const logEvent = (label, source = 'auto') => {
  if (previewMinute !== null || !label) return;
  eventLog.record({
    time: clockText(effectiveMinute()),
    label,
    moodLabel: moodSystem.current()?.label ?? null,
    source,
  });
  if (!logPanelEl?.hidden) renderLogPanelFn?.();
};
let shownMemories = [];   // on the wall now, slot by slot
let shownKey = null;
let shownKeepsakes = [];  // on the shelf now, slot by slot
let shownKeepsakeKey = null;
const camGoal = { pos: new THREE.Vector3(), look: new THREE.Vector3(), offset: 0, active: false };
let closeUp = false;
let closeDist = 0;        // how far off the close view stands, in this window
let pendingInstantPreview = false;
const syncCloserButton = () => {
  document.getElementById('btn-closer')?.classList.toggle('on', closeUp);
};

const portrait = () => window.innerHeight > window.innerWidth;
const frameMode = () => FRAME_PARAM ?? (portrait() ? I.framing.overview.portrait : I.framing.overview.landscape);

function uiFractions() {
  const h = window.innerHeight;
  const top = document.getElementById('time-display').getBoundingClientRect().bottom / h;
  const bottom = 1 - document.getElementById('ui-bottom').getBoundingClientRect().top / h;
  // an instance whose controls leave the middle free says how much to keep clear itself
  const own = I.framing.overview.clear?.[portrait() ? 'portrait' : 'landscape'];
  return { top: Math.min(top + 0.02, 0.4), bottom: Math.min(bottom + 0.02, 0.4), side: 0.02, ...own };
}

function placeAnchor(place) {
  const a = room.places[place];
  if (!a) throw new Error(`place "${place}": not in the room pack's places`);
  return a;
}
const placePoint = (place) => placeAnchor(place).getWorldPosition(new THREE.Vector3());
const standing = (act) => CP.poses[act.pose].kind === 'stand';
// the place the character is at or on the way to: an errand's, else the activity's
const errandSpot = () => { const e = director?.errand && BP.motion.errands[director.errand]; return e && director.errandStage !== 'back' ? { ...e, place: director.errandPlace } : null; };
// where an activity puts the character, and the way it faces there (rad)
function spotOf(act) {
  if (!standing(act)) return { point: placePoint(act.place), yaw: new THREE.Euler().setFromQuaternion(placeAnchor(act.place).getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y };
  const [x, z] = RP.walk.stand[act.place];
  return { point: new THREE.Vector3(x, RP.walk.floorY, z), yaw: THREE.MathUtils.degToRad(RP.walk.face?.[act.place] ?? 0) };
}

function overviewBox() {
  const mode = frameMode();
  if (mode === 'places') {
    const f = RP.framing.places;
    const box = new THREE.Box3().setFromPoints(f.names.map(placePoint)).expandByVector(new THREE.Vector3(f.pad, 0, f.pad));
    box.min.y = f.y[0]; box.max.y = f.y[1];
    return box;
  }
  if (mode === 'here') {
    const f = RP.framing.here;
    const c = spotOf(liveActNow()).point;
    return new THREE.Box3(new THREE.Vector3(c.x - f.half, f.y[0], c.z - f.half), new THREE.Vector3(c.x + f.half, f.y[1], c.z + f.half));
  }
  return room.frameBox;
}

// the plan's date: today in the instance's time zone, or ?date
function today() {
  if (DATE_PARAM) return dayInfo(Number(DATE_PARAM[1]), Number(DATE_PARAM[2]), Number(DATE_PARAM[3]));
  const now = clockAt();
  return dayInfo(now.year, now.month, now.day);
}
const nowPlan = () => life.at(today(), effectiveMinute());
const skyNow = () => weather?.at(today(), effectiveMinute()) ?? null;
const monthDayOf = (date) => `${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
const currentAct = () => nowPlan().act;

/** What conditions (rules.js) are judged against, at an hour (and an activity other than its own). */
function conditionContext(hour, activityId = currentAct().id, way = currentAct().way) {
  const date = today();
  // ?day=N stands in for the day of the month, to see both the even and the odd days
  const day = params.get('day') ? Number(params.get('day')) : date.day;
  const sky = skyNow();
  const mood = moodSystem.current();
  return { dayOfMonth: day, hour, activityId, way, weekday: date.weekday, portrait: portrait(), needs: nowPlan().needs,
    monthDay: monthDayOf(date), season: sky?.season, weather: sky?.kind,
    mood: mood?.id ?? null, buffs: mood ? mood.buffs.map((b) => b.id) : [] };
}
// an activity's label or close view: one value, or a list whose first holding entry counts
const firstHolding = (list, ctx) => [list].flat().find((x) => typeof x === 'string' || holds(x.when, ctx));
const labelOf = (act, hour = effectiveHour()) => { const l = firstHolding(act.label, conditionContext(hour, act.id)); return typeof l === 'string' ? l : l?.text ?? ''; };

// The first of the instance's homes whose condition holds, else the overview.
function homeSpec() {
  const ctx = conditionContext(effectiveHour());
  return I.framing.homes.find((h) => holds(h.when, ctx)) ?? null;
}
const homeKind = () => homeSpec()?.name ?? 'overview';

function computeHome() {
  if (RP.stage?.camera) {
    home = {
      kind: 'stage',
      position: new THREE.Vector3(...RP.stage.camera.position),
      target: new THREE.Vector3(...RP.stage.camera.target),
      offset: 0,
    };
    return;
  }
  const f = uiFractions();
  const h = homeSpec();
  if (h) {
    const b = RP.framing.boxes[h.box];
    if (!b) throw new Error(`home "${h.name}": no box "${h.box}" in the room pack`);
    const r = fitBox(camera, new THREE.Box3(new THREE.Vector3(...b[0]), new THREE.Vector3(...b[1])),
      { azimuthDeg: h.azimuthDeg, elevationDeg: h.elevationDeg, ...f });
    home = { kind: h.name, position: r.position, target: r.target, offset: r.offsetNdcY + (h.shift ?? 0) };
    return;
  }
  const ov = I.framing.overview;
  const r = fitBox(camera, overviewBox(), { azimuthDeg: ov.azimuthDeg, elevationDeg: ov.elevationDeg, centre: true, ...f });
  home = { kind: 'overview', position: r.position, target: r.target, offset: r.offsetNdcY };
}

function goHome(instant = false) {
  closeUp = false;
  syncCloserButton();
  goTo(home.position, home.target, home.offset, instant);
}

function goTo(pos, look, offset, instant) {
  camGoal.pos.copy(pos);
  camGoal.look.copy(look);
  camGoal.offset = offset;
  camGoal.active = true;
  if (instant) {
    camera.position.copy(pos);
    controls.target.copy(look);
    camGoal.currentOffset = offset;
    applyOffset(camera, offset, window.innerWidth, window.innerHeight);
  }
}

function effectiveMinute() {
  if (previewMinute !== null) return previewMinute;
  const now = clockAt();
  return now.hour * 60 + now.minute;
}
const effectiveHour = () => Math.floor(effectiveMinute() / 60);

// While walking from one activity to another only what is worn both where it left and where it goes
// stays on: the rest goes on on arrival.
let leaving = null;       // { hour, act } where the current walk started
let appliedHour = null;   // the hour applyHour last showed
function applyAccessories(hour) {
  if (ACC_OVERRIDE !== null) {
    const on = ACC_OVERRIDE.split(',').map((n) => n.trim().toLowerCase());
    character.setAccessories(Object.fromEntries(
      Object.keys(character.accessories).map((n) => [n, on.includes(n.toLowerCase())])));
    return;
  }
  const ctx = conditionContext(hour, placedAct?.id, placedAct?.way);
  const also = leaving && conditionContext(leaving.hour, leaving.act.id, leaving.act.way);
  character.setAccessories(Object.fromEntries(
    Object.entries(CP.accessories ?? {}).map(([name, cond]) => [name, holds(cond, ctx) && (!also || holds(cond, also))])));
}

// Likewise the room: a state of both activities holds while walking; the new one's on arrival.
const shared = (a, b) => (a ?? []).filter((s) => (b ?? []).includes(s));

let lastKey = '';
let lastLookName = null;
// a new segment of the plan, or a new hour of the same one (the look), applies again
const planKey = (hour, plan) => `${today().key}|${hour}|${plan.segment.start}|${plan.act.id}|${plan.act.way}|${plan.act.place}`;
let brokenKey = null;
// The room's season, weather and decorations: sent again only when they change, the weather's
// shares by more than a step too small to see
let lastSky = '';
let lastErrand = null;
function applySky(hour, refreshLook = true) {
  const sky = skyNow();
  if (!sky || !room?.setSky) return false;
  const ctx = conditionContext(hour);
  const decorations = Object.entries(RP.decorations ?? {}).filter(([, d]) => holds(d.when, ctx)).map(([n]) => n);
  const shares = Object.fromEntries(KINDS.map((k) => [k, sky[k]]));
  const key = JSON.stringify([sky.season, decorations, KINDS.map((k) => Math.round(sky[k] * 200))]);
  if (key === lastSky) return false;
  room.setSky({ season: sky.season, shares, decorations }, refreshLook);
  lastSky = key;
  return true;
}

// the photos of the plan's date: hung again only when the date brings other memories
function applyPhotos() {
  if (!memories || !room?.photos) return null;
  const list = memories.shown(today(), room.photos.count, skyNow()?.season ?? null);
  const key = list.map((m) => m.id).join('|');
  if (key === shownKey) return null;
  shownKey = key;
  shownMemories = list;
  return room.photos.set(list.map((m) => packFile(MP, m.photo)));
}

function applyKeepsakes() {
  if (!keepsakeItems || !room?.keepsakes) return null;
  const ctx = conditionContext(effectiveHour());
  const list = keepsakeItems.shown(today(), ctx, room.keepsakes.count);
  const key = list.map((k) => k.id).join('|');
  if (key === shownKeepsakeKey) return null;
  shownKeepsakeKey = key;
  shownKeepsakes = list;
  return room.keepsakes.set(list.map((k) => ({
    photo: k.photo ? packFile(MP, k.photo) : null,
    icon: k.icon ?? null,
  })));
}

const CARD_SECONDS = 8;
let cardTimer = null;
const hideCard = () => { document.getElementById('memory-card').classList.remove('on'); clearTimeout(cardTimer); };
document.querySelector('#memory-card .close')?.addEventListener('click', (e) => {
  e.stopPropagation();
  hideCard();
});
// the day, place and diary words of a tapped photo, over the photo (under it when the time card is in
// the way): the character, and its line, are below the wall
function showCard(m, point) {
  const el = document.getElementById('memory-card');
  const [y, mo, d] = m.date.split('-').map(Number);
  el.querySelector('.date').textContent = `${y}年${mo}月${d}日`;
  el.querySelector('.place').textContent = m.place;
  el.querySelector('.text').textContent = m.text;
  const v = point.clone().project(camera);
  const px = (v.x + 1) / 2 * window.innerWidth, py = (1 - v.y) / 2 * window.innerHeight;
  const w = el.offsetWidth, h = el.offsetHeight, gap = 28;
  const top = document.getElementById('time-display').getBoundingClientRect().bottom + 8;
  const x = Math.min(window.innerWidth - w - 8, Math.max(8, px - w / 2));
  const below = py + gap, above = py - gap - h;
  const yPos = above >= top ? above : below;
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(yPos)}px)`;
  el.classList.add('on');
  clearTimeout(cardTimer);
  cardTimer = setTimeout(hideCard, CARD_SECONDS * 1000);
}

// a tap: a photo or keepsake shows its card and the character answers; anything else opens the
// context action menu on real user taps, or falls back to direct reaction
function onTap(hit, opts = {}) {
  const kSlot = hit?.kind === 'target' && room?.keepsakes ? room.keepsakes.slotOf(hit.node) : -1;
  const k = kSlot >= 0 ? shownKeepsakes[kSlot] : null;
  if (k) {
    closeActionMenuFn?.();
    audio.playTap();
    const point = room.keepsakes.pointOf(kSlot);
    showCard({ date: k.date, place: k.name, text: k.text }, point);
    const pickClip = (v) => (Array.isArray(v) ? v[Math.floor(memoryRandom() * v.length)] : v);
    const clips = keepsakeItems.move(k, memoryRandom).map((g) => pickClip(BP.memories.gestures[g]));
    director.recall({ point, line: keepsakeItems.line(k, conditionContext(effectiveHour(), director.activity ?? undefined), memoryRandom), clips });
    return { ...hit, memory: k.id };
  }
  const slot = hit?.kind === 'target' && room.photos ? room.photos.slotOf(hit.node) : -1;
  const m = slot >= 0 ? shownMemories[slot] : null;
  if (!m) {
    hideCard();
    if (hit && opts.showMenu && BP.interactions && openActionMenuFn) {
      const opened = openActionMenuFn(hit, opts.x ?? window.innerWidth / 2, opts.y ?? window.innerHeight / 2);
      if (opened) return hit;
    }
    if (hit) {
      if (hit.kind === 'target' && hit.id === 'clock') audio.playClock();
      else audio.playTap();
      director.react(hit);
    }
    return hit;
  }
  closeActionMenuFn?.();
  audio.playTap();
  const point = room.photos.pointOf(slot);
  showCard(m, point);
  director.recall({ point, line: memories.line(m, conditionContext(effectiveHour(), director.activity ?? undefined), memoryRandom) });
  return { ...hit, memory: m.id };
}

function update() {
  const hour = effectiveHour();
  const plan = nowPlan();
  const act = plan.act;
  if (!director) {
    if (!weatherOpen) updateUI(hour, plan);
    return;
  }
  try {
    const skyChanged = applySky(hour, false);
    const lookName = room.lookForHour(hour);
    moodSystem.tick();
    const nowMin = effectiveMinute();
    const nowProtected = isProtectedAct(act, nowMin);
    if (wasProtected && !nowProtected && previewMinute === null) autonomySystem?.scheduleNext();
    wasProtected = nowProtected;
    if (userAction && Date.now() >= userAction.endsAt) finishUserActionFn?.();
    if (autoAction && (previewMinute !== null || userAction || nowProtected || Date.now() >= autoAction.endsAt)) {
      if (!nowProtected && !userAction && previewMinute === null) autonomySystem?.scheduleNext();
      autoAction = null;
      lastKey = '';
    }
    const liveAct = userAction?.act ?? autoAction?.act ?? act;
    if (autonomySystem?.enabled && !userAction && !autoAction && autonomySystem.shouldPick({
      nowActId: act.id,
      isMust: nowProtected,
      hasUserAction: Boolean(userAction),
      isPreview: previewMinute !== null,
    })) {
      startAutoPickFn?.({ force: false });
    }
    moodSystem.syncAmbient({ weather: skyNow()?.kind ?? null, asleep: isAsleepAct(liveAct) });
    audio.setAmbient({ rain: skyNow()?.rain ?? 0, night: lookName === 'night' });
    if (lastLookName !== null && (lookName !== lastLookName || skyChanged)) {
      room.setLook(lookName);
      character.setLook(lookName);
      lastLookName = lookName;
    }
    updateUI(hour, plan);
    applyPhotos()?.catch(brokeAfterLoad);
    applyKeepsakes()?.catch(brokeAfterLoad);
  } catch (err) {
    brokeAfterLoad(err);
  }
  // close up, the camera goes along to an errand's place and back
  const stage = director.errand && director.errandStage;
  if (stage !== lastErrand) {
    lastErrand = stage;
    if (closeUp && (stage === 'use' || !stage)) goClose();
  }
  const key = planKey(hour, plan);
  if (userAction || autoAction || key === lastKey || key === brokenKey) return;
  try {
    const instantNow = pendingInstantPreview;
    pendingInstantPreview = false;
    applyHour(hour, act, { instant: instantNow });
    lastKey = key;
    if (!logPanelEl?.hidden) renderLogPanelFn?.();
  } catch (err) {
    brokenKey = key;
    brokeAfterLoad(err);
  }
}

function serveMeal() {
  if (!director || !room?.meal) return;
  const shown = room.meal.shown();
  const plan = shown ? nowPlan() : null;
  const step = serving.tick(shown ? {
    shown, live: liveActNow().id, planned: plan.act.id, segment: { ...plan.segment, key: `${today().key}|${plan.segment.start}` },
    minute: effectiveMinute(), preview: previewMinute, bites: director.linger?.marks.bite ?? 0, now: performance.now() / 1000,
  } : { shown });
  if (step === mealStep) return;
  mealStep = step;
  if (step !== null) room.meal.set(leftAt(RP.meal.foods, RP.meal.order, step));
}

function transitionToAct(hour, act, { instant = false } = {}) {
  const prev = placedAct;
  // a new activity ends an errand: the character walks to the activity's place from where it is
  const moves = prev && (prev.place !== act.place || prev.pose !== act.pose || Boolean(director.errand));
  placedAct = act;
  if (!prev || instant) {
    leaving = null;
    if (prev && instant) director.freeze();
    room.setState(act.roomState ?? []);
    director.place(act, act.pose);
    applyAccessories(hour);
    if (prev && instant) director.thaw();
    return Boolean(moves);
  } else if (moves) {
    // a walk under way keeps the activity it left; an errand's walk has left none
    leaving ??= { hour: appliedHour, act: prev };
    room.setState(shared(leaving.act.roomState, act.roomState));
    applyAccessories(hour);
    director.goTo(act, () => {
      leaving = null;
      room.setState(placedAct.roomState ?? []);
      applyAccessories(effectiveHour());
      if (closeUp) goClose();
    });
  } else if (director.walking) {
    // another activity at the walk's goal: the arrival applies the room and accessories
    director.setActivity(act);
  } else {
    room.setState(act.roomState ?? []);
    applyAccessories(hour);
    director.setActivity(act);
  }
  return moves;
}

function applyHour(hour, act, { instant = false } = {}) {
  const look = room.lookForHour(hour);
  room.setLook(look);
  character.setLook(look);
  lastLookName = look;
  if (previewMinute === null) moodSystem.recordActivity(act.id, act.way);
  const moves = transitionToAct(hour, act, { instant });
  const kindChanged = home && homeKind() !== home.kind;
  if (kindChanged || (home && frameMode() === 'here')) computeHome();
  if (closeUp && (!moves || instant)) goClose();
  else if (!closeUp && (kindChanged || (home && frameMode() === 'here'))) goHome(instant);
  appliedHour = hour;
}

// a box in the character's own space, seen from azimuth/elevation measured from the way it faces
function characterView(boxCorners, azRel, el) {
  const { yaw } = spotOf(errandSpot() ?? liveActNow());
  characterGroup.updateMatrixWorld(true);
  const pts = [];
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
    pts.push(new THREE.Vector3(boxCorners[x][0], boxCorners[y][1], boxCorners[z][2]).applyMatrix4(characterGroup.matrixWorld));
  }
  return fitBox(camera, new THREE.Box3().setFromPoints(pts), {
    azimuthDeg: THREE.MathUtils.radToDeg(yaw) + azRel, elevationDeg: el, ...uiFractions(),
  });
}

function isCloseViewBlocked(pos, target) {
  if (!room?.root) return 0;
  const onCharacter = new THREE.Box3(new THREE.Vector3(...CP.body.closeBox[0]), new THREE.Vector3(...CP.body.closeBox[1])).expandByScalar(0.12);
  charCamDir.subVectors(target, pos);
  const dist = charCamDir.length();
  if (dist < 0.2) return 0;
  charCamDir.divideScalar(dist);
  charCamProbe.set(pos, charCamDir);
  charCamProbe.far = Math.max(0.1, dist - 0.35);
  const hits = charCamProbe.intersectObject(room.root, true);
  // a wall the room takes away for a camera there does not block it
  const gone = room.goneFrom?.(pos) ?? new Set();
  let blockScore = 0;
  for (const h of hits) {
    let vis = true;
    for (let o = h.object; o; o = o.parent) {
      if (!o.visible || gone.has(o)) { vis = false; break; }
      if (/^(Walls_|Window_Glass|Floor|Rug|Island|Curtains)/.test(o.name)) { vis = false; break; }
    }
    if (!vis) continue;
    // a quilt over the body, a chair around it: they lie on the character, not in front of it
    if (onCharacter.containsPoint(characterGroup.worldToLocal(h.point))) continue;
    // Closer obstacles block harder than small far items
    blockScore = Math.max(blockScore, 1 - h.distance / Math.max(0.5, dist));
  }
  return blockScore;
}

function goClose() {
  if (RP.stage?.camera) { goHome(); return; }
  const act = liveActNow();
  // nobody to come closer to while out: the room
  if (director?.away) { goHome(); return; }
  const e = errandSpot();
  const c = (e ? e.close : act.close && firstHolding(act.close, conditionContext(effectiveHour(), act.id))) ?? I.framing.close;
  const azCandidates = [0, 38, -38, 72, -72, 118, -118].map((d) => c.azimuthDeg + d);
  let best = null;
  let bestBlock = Infinity;
  for (const az of azCandidates) {
    const r = characterView(CP.body.closeBox, az, c.elevationDeg);
    const block = isCloseViewBlocked(r.position, r.target);
    if (block < bestBlock) {
      best = r;
      bestBlock = block;
      if (block === 0) break;
    }
  }
  closeUp = true;
  closeDist = best.position.distanceTo(best.target);
  syncCloserButton();
  goTo(best.position, best.target, best.offsetNdcY, false);
}

function updateUI(hour, plan) {
  const now = clockAt();
  const date = today();
  const pad = (n) => String(n).padStart(2, '0');
  const preview = previewMinute !== null;
  const dispMinute = effectiveMinute() % 60;
  const dispHour = effectiveHour();
  room?.setTime?.({ hour: dispHour, minute: dispMinute, year: date.year, month: date.month, day: date.day, weekday: date.weekday });
  document.getElementById('date-line').textContent =
    `${date.year}年${date.month}月${date.day}日（${WEEKDAY_JA[date.weekday]}）${preview ? '・プレビュー' : ''}`;
  document.getElementById('clock-hm').textContent = previewMinute !== null ? clockText(previewMinute) : `${pad(now.hour)}:${pad(now.minute)}`;
  document.getElementById('clock-s').textContent = previewMinute !== null ? '00' : pad(now.second);
  document.getElementById('activity-line').textContent = `いま：${userAction ? userAction.item.label : (autoAction ? labelOf(autoAction.act) : labelOf(plan.act))}`;
  const nextLine = document.getElementById('next-line');
  nextLine.textContent = `つぎ ${clockText(plan.next.start)} ${plan.act.endLabel ?? plan.next.act.soon}`;
  renderMoodUIFn?.();
  const sky = skyNow();
  const chip = document.getElementById('weather-chip');
  if (sky && I.ui.weather) {
    const w = I.ui.weather[sky.kind];
    const isNight = room?.lookForHour(hour) === 'night';
    const icon = isNight && sky.kind === 'sunny' ? '☾' : w.icon;
    const text = `${icon} ${w.text}|${I.ui.seasons[sky.season]}${usePseudoFallback ? '|pseudo' : ''}`;
    if (chip.dataset.text !== text) {
      chip.dataset.text = text;
      chip.textContent = `${icon} ${w.text}`;
      const season = document.createElement('span');
      season.className = 'season';
      season.textContent = I.ui.seasons[sky.season];
      chip.append(season);
      if (usePseudoFallback) {
        const note = document.createElement('span');
        note.className = 'pseudo';
        note.textContent = '疑似天気';
        chip.append(note);
      }
    }
  }
}

// tab ids in index.html: tab-now plus one per key of the instance's ui.tabs
const TABS = { now: null, ...I.ui.tabs };
for (const [id, hour] of Object.entries(TABS)) {
  const tab = document.getElementById(`tab-${id}`);
  if (!tab) throw new Error(`ui.tabs.${id}: index.html has no #tab-${id}`);
  tab.addEventListener('click', () => {
    const seasonalHour = id === 'evening' ? room?.hourForLook?.('evening') : null;
    const targetHour = seasonalHour ?? hour;
    previewMinute = targetHour === null ? null : targetHour * 60;
    pendingInstantPreview = previewMinute !== null;
    if (previewMinute !== null) clearUserActionForPreview();
    else autonomySystem?.scheduleNext();
    for (const k of Object.keys(TABS)) document.getElementById(`tab-${k}`).classList.toggle('active', k === id);
    lastKey = '';
    update();
  });
}
document.getElementById('btn-closer').addEventListener('click', () => {
  if (!character) return;
  if (closeUp && home) goHome();
  else goClose();
});
document.getElementById('btn-reset').addEventListener('click', () => { if (home) goHome(); });
controls.addEventListener('start', () => { camGoal.active = false; });

// a room may ask for no more pixels than the device can shade in time
function fitPixels() {
  const most = room?.tier ? Math.sqrt(room.tier.pixels / (window.innerWidth * window.innerHeight)) : Infinity;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, room?.tier?.ratio ?? 2, most) * Math.sqrt(room?.pace?.share ?? 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitPixels();
  postfx?.resize();
  if (room && character) {
    computeHome();
    if (!closeUp) goHome(true);
    applyAccessories(effectiveHour());
  }
  camera.updateProjectionMatrix();
});

// ?cam=x,y,z&look=x,y,z pins the camera (screenshots from fixed angles)
function pinnedCamera() {
  const cam = params.get('cam'), look = params.get('look');
  if (!cam || !look) return;
  goTo(new THREE.Vector3(...cam.split(',').map(Number)), new THREE.Vector3(...look.split(',').map(Number)), 0, true);
  camGoal.active = false;
}

const findNode = (root, rx) => { let hit = null; root.traverse((o) => { if (!hit && rx.test(o.name)) hit = o; }); return hit; };

// Every name one file uses from another must exist there (the table in ARCHITECTURE.md): a missing
// one would otherwise drop a frame, an accessory or a tint without a word.
function checkContracts() {
  const ids = BP.activities.map((a) => a.id);
  const needs = life.needNames;
  const moodExtra = { moodIds: Object.keys(BP.moods?.moods ?? {}), buffIds: Object.keys(BP.moods?.buffs ?? {}) };
  if (new Set(ids).size !== ids.length) throw new Error(`behaviour pack ${BP.id}: activities: an id twice`);
  const lineList = (v, at) => {
    const list = [v].flat();
    if (!list.length || list.some((l) => typeof l !== 'string' && typeof l?.text !== 'string')) throw new Error(`${at} is a line or a list of lines`);
    list.forEach((l, i) => { if (typeof l !== 'string') checkCondition(l.when, `${at}[${i}]`, ids, needs, moodExtra); });
  };
  for (const a of [...roles.ways.values()].flat()) {
    const at = `behaviour pack ${BP.id}: activity "${a.id}" (${a.way} at ${a.place})`;
    if (!CP.poses[a.pose]) throw new Error(`${at}: pose "${a.pose}" is not in the character pack`);
    const kind = CP.poses[a.pose].kind;
    if (!['seat', 'lie', 'stand'].includes(kind)) throw new Error(`character pack ${CP.id}: poses.${a.pose}.kind is "seat", "lie" or "stand"`);
    if (kind === 'stand' ? !RP.walk?.stand?.[a.place] : !room.places[a.place]) throw new Error(`${at}: place "${a.place}" is not in the room pack's ${kind === 'stand' ? 'walk.stand' : 'places'}`);
    if (a.away && kind !== 'stand') throw new Error(`${at}: away is a pose of kind "stand" (out at that place)`);
    for (const s of a.roomState ?? []) if (!RP.states[s]) throw new Error(`${at}: room state "${s}" is not in the room pack`);
    lineList(a.label, `${at}.label`);
    if (typeof a.soon !== 'string' || !a.soon) throw new Error(`${at}.soon is the text of the "next" line`);
    if (a.endLabel !== undefined && typeof a.endLabel !== 'string') throw new Error(`${at}.endLabel is a text`);
    if (a.close !== undefined) [a.close].flat().forEach((c, i) => {
      if (!Number.isFinite(c?.azimuthDeg) || !Number.isFinite(c?.elevationDeg)) throw new Error(`${at}.close[${i}] needs azimuthDeg and elevationDeg`);
      checkCondition(c.when, `${at}.close[${i}]`, ids, needs, moodExtra);
    });
    a.prefer.forEach((p, i) => {
      checkCondition(p.when, `${at}.prefer[${i}].when`, ids, needs, moodExtra);
      for (const k of ['portrait', 'activities', 'mood', 'buffs']) if (p.when?.[k] !== undefined) throw new Error(`${at}.prefer[${i}].when: "${k}" would make the plan differ by screen, live state, or by itself`);
    });
    if (a.arrive) lineList(a.arrive.lines, `${at}.arrive.lines`);
    if (a.tap) {
      lineList(a.tap.lines, `${at}.tap.lines`);
      for (const c of [a.tap.clip ?? []].flat()) if (!BP.motion.clips[c]) throw new Error(`${at}.tap.clip "${c}" is not a clip of the behaviour pack`);
    }
    for (const k of Object.keys(a.effects)) if (!needs.includes(k)) throw new Error(`${at}.effects.${k} is not a need of day.needs`);
  }
  for (const [name, cond] of Object.entries(CP.accessories ?? {})) {
    checkCondition(cond, `character pack ${CP.id}: accessories.${name}`, ids, needs, moodExtra);
  }
  const weatherWanted = Object.values(BP.day.choices).some((c) => c.weather);
  if (weatherWanted && !I.climate) throw new Error(`behaviour pack ${BP.id}: day.choices use "weather"; the instance has no climate`);
  if (I.climate) {
    for (const k of KINDS) {
      const w = I.ui.weather?.[k];
      if (typeof w?.icon !== 'string' || typeof w?.text !== 'string') throw new Error(`instance: ui.weather.${k} is { icon, text }`);
    }
    for (const s of SEASONS) if (typeof I.ui.seasons?.[s] !== 'string') throw new Error(`instance: ui.seasons.${s} is a text`);
  }
  for (const [name, d] of Object.entries(RP.decorations ?? {})) {
    checkCondition(d.when, `room pack ${RP.id}: decorations.${name}.when`, ids, needs, moodExtra);
    for (const k of ['activities', 'needs', 'portrait', 'hours', 'mood', 'buffs']) if (d.when?.[k] !== undefined) throw new Error(`room pack ${RP.id}: decorations.${name}.when: "${k}" (decorations go by the date, the season and the weather)`);
  }
  if (RP.decorations && !room.setSky) throw new Error(`room pack ${RP.id}: decorations need the pack's code to show them (setSky)`);
  for (const h of I.framing.homes) {
    checkCondition(h.when, `instance: framing.homes "${h.name}".when`, ids, needs, moodExtra);
    if (!RP.framing.boxes[h.box]) throw new Error(`instance: framing.homes "${h.name}" box "${h.box}" is not in the room pack`);
  }
  for (const [id, re] of Object.entries(RP.targets ?? {})) {
    const rx = new RegExp(re);
    if (!findNode(room.root, rx)) throw new Error(`room pack ${RP.id}: targets.${id} matches no part of the room GLB`);
  }
  if (!RP.walk?.hub) throw new Error(`room pack ${RP.id}: walk.hub is needed to walk`);
  for (const id of Object.keys(TABS)) {
    if (TABS[id] !== null && (!Number.isInteger(TABS[id]) || TABS[id] < 0 || TABS[id] > 23)) throw new Error(`instance: ui.tabs.${id} is not a whole hour 0-23`);
  }
}

const loadGLB = (url) => loadModel(new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_DECODER)).setMeshoptDecoder(MeshoptDecoder), url);

installHooks({
  THREE, renderer, scene, camera, controls, characterGroup, camGoal, cfg,
  get: () => ({ room, mealStep, character, director, rig, props, behavior: BP, home, closeUp, look: room?.lookForHour(effectiveHour()), activity: currentAct() }),
  sky: {
    at: (key, hm) => { if (!weather) return null; const [y, m, d] = key.split('-').map(Number); const [h, mi] = hm.split(':').map(Number); return weather.at(dayInfo(y, m, d), h * 60 + mi); },
    day: (key) => { if (!weather) return null; const [y, m, d] = key.split('-').map(Number); return weather.day(dayInfo(y, m, d)); },
    now: () => skyNow(),
  },
  life: {
    plan: (key) => { const [y, m, d] = key.split('-').map(Number); return life.plan(dayInfo(y, m, d)); },
    at: (key, hm) => { const [y, m, d] = key.split('-').map(Number); const [h, mi] = hm.split(':').map(Number); const r = life.at(dayInfo(y, m, d), h * 60 + mi); return { id: r.act.id, start: r.segment.start, next: { start: r.next.start, id: r.next.act.id }, needs: r.needs }; },
    activity: (id) => BP.activities.find((a) => a.id === id),
    now: () => { const r = nowPlan(); return { date: today().key, minute: effectiveMinute(), id: r.act.id, label: labelOf(r.act), next: { start: r.next.start, id: r.next.act.id }, needs: r.needs }; },
    setTime: (hm) => {
      previewMinute = hm === null ? null : hm.split(':').map(Number).reduce((h, m) => h * 60 + m);
      pendingInstantPreview = previewMinute !== null;
      if (previewMinute !== null) clearUserActionForPreview();
      else autonomySystem?.scheduleNext();
      lastKey = '';
      update();
    },
  },
  view: (azRel, el) => {
    const r = characterView(CP.body.bodyBox, azRel, el);
    closeUp = true;
    closeDist = r.position.distanceTo(r.target);
    goTo(r.position, r.target, r.offsetNdcY, true);
    camGoal.active = false;
    controls.update();
  },
  uiFractions,
  mood: moodSystem.enabled ? {
    current: () => moodSystem.current(),
    activeBuffIds: () => moodSystem.activeBuffIds(),
    addBuff: (id, min) => moodSystem.addBuff(id, min),
    tick: () => moodSystem.tick(),
    clear: () => moodSystem.clear(),
  } : null,
  actions: {
    openFor: (hit, x = 480, y = 320) => openActionMenuFn?.(hit, x, y) ?? false,
    items: () => currentMenuItems.map((x) => ({ ...x })),
    choose: (id) => chooseActionFn?.(id) ?? false,
    queue: () => actionQueue.list(),
    active: () => (userAction ? { ...userAction.item, endsAt: userAction.endsAt } : null),
    cancel: (queueId) => actionQueue.remove(queueId),
    finishCurrent: () => finishUserActionFn?.() ?? false,
    close: () => closeActionMenuFn?.(),
  },
  autonomy: {
    pickNow: () => startAutoPickFn?.({ force: true }) ?? null,
    active: () => (autoAction ? { activity: autoAction.choice.activity, way: autoAction.choice.way, endsAt: autoAction.endsAt } : null),
    events: () => eventLog.list(),
    clearEvents: () => eventLog.clear(),
    candidates: () => autonomySystem?.candidates(conditionContext(effectiveHour(), currentAct().id, currentAct().way)).map((c) => `${c.choice.activity}/${c.choice.way}`) ?? [],
  },
  tap: (x, y) => { const hit = onTap(hitTestRef?.(x, y) ?? null); return hit && { kind: hit.kind, id: hit.id, memory: hit.memory }; },
  roles: {
    /** Every activity's ways in this room: { id: [{ way, place, label, pose, bind }] }; skipped, dropped. */
    ways: () => Object.fromEntries([...roles.ways].map(([id, list]) => [id, list.map((a) => ({ way: a.way, place: a.place, pose: a.pose, label: labelOf(a), bind: a.bind, reach: Object.fromEntries(Object.entries(a.reach ?? {}).map(([k, r]) => [k, r.name])) }))])),
    skipped: () => roles.skipped,
    unreached: () => roles.unreached,
    dropped: () => roles.dropped,
    now: () => { const a = currentAct(); return { id: a.id, way: a.way, place: a.place, label: labelOf(a), bind: a.bind }; },
    /** Has the activity now done this way (at this place, when it can take several): no walk if frozen. */
    use: (way, place) => {
      const r = nowPlan();
      const a = roles.ways.get(r.act.id).find((x) => x.way === way && (!place || x.place === place));
      if (!a) throw new Error(`${r.act.id} has no way ${way}${place ? ` at ${place}` : ''}`);
      life.force(today(), effectiveMinute(), a);
      lastKey = '';
      update();
      return { way: a.way, place: a.place };
    },
    unforce: () => { life.force(today(), effectiveMinute(), null); lastKey = ''; update(); },
    /** Sends the character to any activity's way and place, the day plan untouched (tests walk between places). */
    walk: (id, way, place) => {
      const a = roles.ways.get(id)?.find((x) => x.way === way && x.place === place);
      if (!a) throw new Error(`${id} has no way ${way} at ${place}`);
      const prev = placedAct;
      const moves = prev && (prev.place !== a.place || prev.pose !== a.pose);
      placedAct = a;
      moodSystem.recordActivity(a.id, a.way);
      if (moves) {
        room.setState(shared(prev?.roomState, a.roomState));
        applyAccessories(effectiveHour());
        director.goTo(a, () => {
          room.setState(placedAct.roomState ?? []);
          applyAccessories(effectiveHour());
        });
      } else {
        room.setState(a.roomState ?? []);
        applyAccessories(effectiveHour());
        director.setActivity(a);
      }
    },
  },
  memory: {
    shown: () => shownMemories.map((m) => m.id),
    slots: () => room?.photos ? shownMemories.map((m, i) => ({ id: m.id, point: room.photos.pointOf(i), loaded: room.photos.loaded(i) })) : [],
    visit: () => director.visitPhotos(),
    talk: () => director.talkNow(),
    card: () => { const el = document.getElementById('memory-card'); const r = el.getBoundingClientRect(); return { on: el.classList.contains('on'), text: el.innerText, rect: [r.left, r.top, r.right, r.bottom] }; },
  },
  hit: (x, y) => hitTestRef?.(x, y) ?? null,
});

Promise.all([
  loadModule(RP).then((m) => m.loadRoom({ scene, camera, renderer, pack: RP, loadGLB, file: (rel) => packFile(RP, rel), words: cfg.behavior.screen })),
  loadModule(CP).then((m) => m.loadCharacter(CP)),
  realWeather,
]).then(([r, c]) => {
  room = r;
  character = c;
  postfx = r.postfx;
  fitPixels();
  checkContracts();
  rig = makeRig(c);
  characterGroup.add(rig.motion);
  rig.motion.add(c.root);
  const dressed = r.setCharacter?.(c, characterGroup);
  checkProps({ behavior: BP, character: CP, room: RP });
  checkInteractions(BP, RP.stage ? null : RP);
  checkAutonomy(BP);
  autonomySystem = makeAutonomy({ config: BP.autonomy ?? null, roles, random: autonomyRandom });
  startAutoPickFn = ({ force = false } = {}) => {
    if (!autonomySystem?.enabled || previewMinute !== null || userAction) return null;
    const plan = nowPlan();
    const nowMin = effectiveMinute();
    const blocked = isProtectedAct(plan.act, nowMin);
    if (blocked) return null;
    if (!force && !autonomySystem.shouldPick({ nowActId: plan.act.id, isMust: blocked, hasUserAction: false, isPreview: false })) {
      return null;
    }
    const ctx = conditionContext(effectiveHour(), plan.act.id, plan.act.way);
    const picked = autonomySystem.pick({ ctx, lastKey: lastAutoKey });
    if (!picked) return null;
    lastAutoKey = `${picked.activity}/${picked.way}`;
    autoAction = { choice: picked, act: picked.act, endsAt: Date.now() + picked.minutes * 60 * 1000 };
    const hour = effectiveHour();
    moodSystem.recordActivity(picked.act.id, picked.act.way);
    transitionToAct(hour, picked.act);
    appliedHour = hour;
    logEvent(picked.label ?? labelOf(picked.act, hour), 'auto');
    updateUI(hour, plan);
    return { activity: picked.activity, way: picked.way, minutes: picked.minutes };
  };
  checkMotion({ behavior: BP, character: CP, room: RP, channels: [...rig.channels, ...propChannels(BP, r.props ?? {}, RP.roles)], places: [...roles.ways.values()].flat().map((a) => a.place) });
  props = makeProps({ behavior: BP, character: c, rig, roomProps: r.props ?? {} });
  director = makeDirector({
    behavior: BP, character: c, arms: CP.reach?.arms, rig, props, group: characterGroup, room: { pack: RP, places: r.places }, camera,
    bubble: makeBubble(document.getElementById('bubble'), camera), random,
    conditionContext: (activityId) => conditionContext(effectiveHour(), activityId),
    mood: moodSystem.enabled ? moodSystem : null,
    onEvent: (name) => { if (previewMinute === null) moodSystem.event(name); },
    clockNow: () => {
      const now = clockAt();
      if (previewMinute !== null) {
        const h = Math.floor(previewMinute / 60) % 24;
        return { ...now, hour: h, minute: previewMinute % 60 };
      }
      return now;
    },
    memories: memories && {
      random: memoryRandom,
      any: () => shownMemories.length > 0,
      talk: (ctx) => { const m = memories.pick(shownMemories, ctx, memoryRandom, BP.memories.fit); return m && memories.line(m, ctx, memoryRandom); },
      visit: (ctx) => {
        const m = memories.pick(shownMemories, ctx, memoryRandom, BP.memories.fit);
        if (!m) return null;
        const pickClip = (v) => (Array.isArray(v) ? v[Math.floor(memoryRandom() * v.length)] : v);
        const clips = memories.move(m, memoryRandom).map((g) => pickClip(BP.memories.gestures[g]));
        return { id: m.id, point: room.photos.pointOf(shownMemories.indexOf(m)), line: memories.line(m, ctx, memoryRandom), clips };
      },
    },
  });
  const hitTest = hitTestRef = makeHitTest({ camera, characterGroup, bodyBox: CP.body.bodyBox, roomRoot: r.root, targets: RP.targets });
  listenTaps(renderer.domElement, (x, y) => {
    if (suppressPointerId !== null) return;
    onTap(hitTest(x, y), { x, y, showMenu: true });
  });
  listenPet(renderer.domElement, hitTest, () => { audio.playPet(); director?.pet?.(); });

  // Sound toggle, daily schedule/diary viewer, and weather/season switcher panels.
  const moodChip = document.getElementById('mood-chip');
  const moodPopover = document.getElementById('mood-popover');
  const renderMoodUI = () => {
    if (!moodChip || !moodPopover) return;
    if (!moodSystem.enabled) {
      moodChip.hidden = true;
      moodPopover.hidden = true;
      return;
    }
    const m = moodSystem.current();
    moodChip.hidden = false;
    moodChip.textContent = `${m.icon} ${m.label}`;
    const head = document.getElementById('mood-head');
    const list = document.getElementById('mood-buff-list');
    head.textContent = `${m.icon} ${m.label}`;
    list.textContent = '';
    if (!m.buffs.length) {
      const empty = document.createElement('div');
      empty.className = 'buff-item';
      empty.textContent = 'ゆったり過ごしている';
      list.append(empty);
      return;
    }
    for (const b of m.buffs) {
      const item = document.createElement('div');
      item.className = 'buff-item';
      const title = document.createElement('div');
      title.className = 'buff-title';
      const name = document.createElement('span');
      name.textContent = b.label;
      title.append(name);
      if (b.remainingMin !== null) {
        const tm = document.createElement('span');
        tm.className = 'buff-time';
        tm.textContent = `あと${b.remainingMin}分`;
        title.append(tm);
      }
      item.append(title);
      if (b.reason) {
        const rs = document.createElement('div');
        rs.className = 'buff-reason';
        rs.textContent = b.reason;
        item.append(rs);
      }
      list.append(item);
    }
  };
  renderMoodUIFn = renderMoodUI;
  const closeMoodPopover = () => {
    if (!moodPopover || moodPopover.hidden) return;
    moodPopover.hidden = true;
    moodChip?.setAttribute('aria-expanded', 'false');
  };
  const actionMenu = document.getElementById('action-menu');
  const actionMenuTitle = document.getElementById('action-menu-title');
  const actionMenuList = document.getElementById('action-menu-list');
  const actionQueueEl = document.getElementById('action-queue');
  let currentMenuHit = null;

  const pickLine = (lines, ctx) => {
    if (!lines?.length) return null;
    const condMatches = lines.filter((l) => typeof l !== 'string' && l?.when !== undefined && holds(l.when, ctx));
    const pool = condMatches.length
      ? condMatches
      : lines.filter((l) => typeof l === 'string' || (l?.when === undefined));
    if (!pool.length) return null;
    const chosen = pool[Math.floor(random() * pool.length)];
    return typeof chosen === 'string' ? chosen : chosen.text;
  };
  const closeActionMenu = () => {
    if (!actionMenu || actionMenu.hidden) return;
    actionMenu.hidden = true;
    currentMenuItems = [];
    currentMenuHit = null;
  };
  closeActionMenuFn = closeActionMenu;

  const renderActionQueue = () => {
    if (!actionQueueEl) return;
    const queued = actionQueue.list();
    actionQueueEl.textContent = '';
    if (!userAction && !queued.length) {
      actionQueueEl.hidden = true;
      return;
    }
    actionQueueEl.hidden = false;
    if (userAction) {
      const chip = document.createElement('div');
      chip.className = 'aq-chip active';
      const lbl = document.createElement('span');
      lbl.textContent = userAction.item.label;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'aq-cancel';
      cancel.setAttribute('aria-label', 'やめる');
      cancel.textContent = '×';
      cancel.addEventListener('click', (e) => {
        e.stopPropagation();
        finishUserAction({ grantBuff: false });
      });
      chip.append(lbl, cancel);
      actionQueueEl.append(chip);
    }
    for (const q of queued) {
      const chip = document.createElement('div');
      chip.className = 'aq-chip';
      const lbl = document.createElement('span');
      lbl.textContent = q.label;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'aq-cancel';
      cancel.setAttribute('aria-label', '取り消す');
      cancel.textContent = '×';
      cancel.addEventListener('click', (e) => {
        e.stopPropagation();
        actionQueue.remove(q.queueId);
      });
      chip.append(lbl, cancel);
      actionQueueEl.append(chip);
    }
  };
  renderActionQueueFn = renderActionQueue;

  const runActivityNow = (item) => {
    const actList = roles.ways.get(item.activity) ?? [];
    const targetAct = item.kind === 'wake'
      ? (actList[0] ?? roles.ways.get('wakeUp')?.[0] ?? null)
      : actList.find((w) => w.way === item.way);
    if (!targetAct) return false;
    userAction = { item, act: targetAct, endsAt: Date.now() + item.minutes * 60 * 1000 };
    autoAction = null;
    autonomySystem?.scheduleNext();
    const hour = effectiveHour();
    const ctx = conditionContext(hour, targetAct.id, targetAct.way);
    const line = pickLine(item.lines, ctx);
    if (previewMinute === null) {
      moodSystem.recordActivity(targetAct.id, targetAct.way);
      if (item.buff) moodSystem.addBuff(item.buff);
    }
    transitionToAct(hour, targetAct);
    appliedHour = hour;
    if (line) director.sayText(line, { clip: item.clip ?? null, look: false });
    logEvent(item.label, 'user');
    renderActionQueue();
    updateUI(hour, nowPlan());
    return true;
  };

  const finishUserAction = () => {
    if (!userAction) return false;
    userAction = null;
    const next = actionQueue.shift();
    if (next) {
      runActivityNow(next);
      return true;
    }
    renderActionQueue();
    autonomySystem?.scheduleNext();
    lastKey = '';
    update();
    return true;
  };
  finishUserActionFn = finishUserAction;

  const chooseAction = (id) => {
    const item = currentMenuItems.find((x) => x.id === id);
    const hit = currentMenuHit;
    if (!item) return false;
    closeActionMenu();
    const ctx = conditionContext(effectiveHour(), placedAct?.id, placedAct?.way);
    if (item.kind === 'pet') {
      audio.playPet();
      director.pet();
      logEvent(item.label, 'user');
      return true;
    }
    if (item.kind === 'quick') {
      audio.playTap();
      const line = pickLine(item.lines, ctx);
      if (previewMinute === null && item.buff) moodSystem.addBuff(item.buff);
      if (line) director.sayText(line, { clip: item.clip ?? null, point: hit?.point ?? null });
      logEvent(item.label, 'user');
      return true;
    }
    if (item.kind === 'moodLine') {
      audio.playTap();
      const m = moodSystem.current();
      const top = m?.buffs?.[0];
      const msg = top?.reason ? `${m.icon} ${m.label}（${top.reason}）` : `${m.icon} ${m.label}`;
      director.sayText(msg, { clip: item.clip ?? null });
      return true;
    }
    if (item.kind === 'talkTarget') {
      if (hit?.kind === 'target' && hit.id === 'clock') audio.playClock();
      else audio.playTap();
      if (hit) director.react(hit);
      return true;
    }
    if (item.kind === 'mumble') {
      const line = pickLine(item.lines, ctx);
      if (line) director.sayText(line, { look: false });
      return true;
    }
    if (item.kind === 'wake') {
      actionQueue.clear();
      return runActivityNow({ ...item, activity: 'wakeUp', way: 'wakeUp' });
    }
    if (item.kind === 'autoPick') {
      const pool = collectRunnableActivities({ config: BP.interactions, ctx, roles });
      if (!pool.length) return false;
      const picked = pool[Math.floor(random() * pool.length)];
      if (userAction) return Boolean(actionQueue.enqueue(picked));
      return runActivityNow(picked);
    }
    if (item.kind === 'activity') {
      if (!userAction) return runActivityNow(item);
      const queued = actionQueue.enqueue(item);
      if (!queued) {
        director.sayText('いま予定がいっぱいだよ');
        return false;
      }
      return true;
    }
    return false;
  };
  chooseActionFn = chooseAction;

  const openActionMenu = (hit, x, y) => {
    if (!BP.interactions || !actionMenu || !actionMenuList) return false;
    const liveAct = userAction?.act ?? placedAct ?? currentAct();
    const ctx = conditionContext(effectiveHour(), liveAct?.id, liveAct?.way);
    const items = resolveActions({
      config: BP.interactions,
      hit,
      ctx,
      asleep: isAsleepAct(liveAct),
      roles,
    });
    if (!items.length) return false;
    closePanels();
    currentMenuHit = hit;
    currentMenuItems = items;
    const title = isAsleepAct(liveAct)
      ? 'すやすや…'
      : (hit.kind === 'character' ? (I.name ?? 'Jolly') : (RP.targetsLabel?.[hit.id] ?? 'できること'));
    actionMenuTitle.textContent = title;
    actionMenuList.textContent = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'am-btn';
      btn.dataset.actionId = item.id;
      btn.textContent = item.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        chooseAction(item.id);
      });
      actionMenuList.append(btn);
    }
    actionMenu.hidden = false;
    const rect = actionMenu.getBoundingClientRect();
    const left = Math.min(window.innerWidth - rect.width - 12, Math.max(12, x + 12));
    const top = Math.min(window.innerHeight - rect.height - 136, Math.max(12, y - 12));
    actionMenu.style.left = `${Math.round(left)}px`;
    actionMenu.style.top = `${Math.round(top)}px`;
    return true;
  };
  openActionMenuFn = openActionMenu;
  actionMenu?.querySelector('.am-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeActionMenu();
  });
  actionMenu?.addEventListener('pointerdown', (e) => e.stopPropagation());

  moodChip?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = moodPopover.hidden;
    closePanels();
    if (open) {
      moodPopover.hidden = false;
      moodChip.setAttribute('aria-expanded', 'true');
      renderMoodUI();
    }
  });
  moodPopover?.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('pointerdown', (e) => {
    const moodOpen = moodPopover && !moodPopover.hidden && !moodPopover.contains(e.target) && !moodChip?.contains(e.target);
    const menuOpen = actionMenu && !actionMenu.hidden && !actionMenu.contains(e.target);
    if (moodOpen || menuOpen) {
      if (moodOpen) closeMoodPopover();
      if (menuOpen) closeActionMenu();
      if (e.target === renderer.domElement) suppressPointerId = e.pointerId;
    }
  });
  const clearSuppress = (e) => {
    if (suppressPointerId !== null && e.pointerId === suppressPointerId) {
      // Delay clear by one microtask/frame so listenTaps' pointerup handler sees it first.
      const id = suppressPointerId;
      queueMicrotask(() => { if (suppressPointerId === id) suppressPointerId = null; });
    }
  };
  document.addEventListener('pointerup', clearSuppress);
  document.addEventListener('pointercancel', clearSuppress);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closePanels();
    }
  });
  renderMoodUI();

  const btnSound = document.getElementById('btn-sound');
  const btnLog = document.getElementById('btn-log');
  const btnSky = document.getElementById('btn-sky');
  const logPanel = document.getElementById('log-panel');
  logPanelEl = logPanel;
  const skyPanel = document.getElementById('sky-panel');
  const closePanels = () => {
    closeMoodPopover();
    closeActionMenu();
    logPanel.hidden = true;
    skyPanel.hidden = true;
    btnLog.classList.remove('on');
    btnSky.classList.remove('on');
  };
  btnSound?.addEventListener('click', async () => {
    audio.setAmbient({ rain: skyNow()?.rain ?? 0, night: room?.lookForHour(effectiveHour()) === 'night' });
    const on = await audio.toggle();
    btnSound.classList.toggle('on', on);
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.textContent = on ? '♪ON' : '♪';
  });
  const renderLogPanel = () => {
    const schedEl = document.getElementById('sched-list');
    const eventEl = document.getElementById('event-list');
    const diaryEl = document.getElementById('diary-list');
    const d = today();
    const day = life.plan(d);
    const nowMin = effectiveMinute();
    const list = Array.isArray(day) ? day : (day.segments ?? []);
    schedEl.textContent = '';
    for (const seg of list) {
      const act = life.at(d, seg.start)?.act ?? BP.activities.find((a) => a.id === (seg.id ?? seg.activity));
      const row = document.createElement('button');
      row.type = 'button';
      const isNow = nowMin >= seg.start && nowMin < seg.end;
      row.className = `sched-row${isNow ? ' now' : ''}`;
      const tm = document.createElement('span');
      tm.className = 'sched-time';
      tm.textContent = clockText(seg.start);
      const lbl = document.createElement('span');
      lbl.textContent = act ? labelOf(act, Math.floor(seg.start / 60)) : (seg.id ?? '');
      row.append(tm, lbl);
      row.addEventListener('click', () => {
        previewMinute = seg.start;
        pendingInstantPreview = true;
        clearUserActionForPreview();
        for (const k of Object.keys(TABS)) document.getElementById(`tab-${k}`).classList.toggle('active', false);
        lastKey = '';
        update();
        renderLogPanel();
      });
      schedEl.append(row);
    }
    if (eventEl) {
      eventEl.textContent = '';
      const evs = eventLog.list().slice(0, 10);
      if (!evs.length) {
        const empty = document.createElement('div');
        empty.className = 'diary-item';
        empty.textContent = 'きょうの出来事はこれから';
        eventEl.append(empty);
      } else {
        for (const ev of evs) {
          const box = document.createElement('div');
          box.className = 'diary-item';
          const meta = document.createElement('div');
          meta.className = 'diary-meta';
          const src = ev.source === 'user' ? 'いっしょに' : '自律';
          meta.textContent = `${ev.time}・${src}${ev.moodLabel ? `・${ev.moodLabel}` : ''}`;
          const body = document.createElement('div');
          body.textContent = ev.label;
          box.append(meta, body);
          eventEl.append(box);
        }
      }
    }
    diaryEl.textContent = '';
    const entries = [...shownMemories, ...shownKeepsakes.map((k) => ({ date: k.date, place: k.name, text: k.text }))];
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'diary-item';
      empty.textContent = '記録はまだありません';
      diaryEl.append(empty);
    } else {
      for (const e of entries) {
        const box = document.createElement('div');
        box.className = 'diary-item';
        const meta = document.createElement('div');
        meta.className = 'diary-meta';
        meta.textContent = `${e.date}・${e.place}`;
        const body = document.createElement('div');
        body.textContent = e.text;
        box.append(meta, body);
        diaryEl.append(box);
      }
    }
  };
  renderLogPanelFn = renderLogPanel;
  btnLog?.addEventListener('click', () => {
    const open = logPanel.hidden;
    closePanels();
    if (open) { renderLogPanel(); logPanel.hidden = false; btnLog.classList.add('on'); }
  });
  logPanel?.querySelector('.panel-close')?.addEventListener('click', closePanels);

  if (baseWeather) {
    btnSky.hidden = false;
    const applySkyChange = () => {
      syncActiveWeather();
      life.reset();
      lastSky = '';
      lastKey = '';
      update();
      if (!logPanel.hidden) renderLogPanel();
      renderSkyChips();
    };
    const renderSkyChips = () => {
      const wRow = document.getElementById('sky-weather-row');
      const sRow = document.getElementById('sky-season-row');
      wRow.textContent = '';
      for (const [val, label] of [[null, '自動'], ...KINDS.map((k) => [k, I.ui.weather?.[k]?.text ?? k])]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `sky-chip${skyOverride.kind === val ? ' active' : ''}`;
        b.textContent = label;
        b.addEventListener('click', () => { skyOverride.kind = val; applySkyChange(); });
        wRow.append(b);
      }
      sRow.textContent = '';
      for (const [val, label] of [[null, '自動'], ...SEASONS.map((s) => [s, I.ui.seasons?.[s] ?? s])]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `sky-chip${skyOverride.season === val ? ' active' : ''}`;
        b.textContent = label;
        b.addEventListener('click', () => { skyOverride.season = val; applySkyChange(); });
        sRow.append(b);
      }
    };
    btnSky.addEventListener('click', () => {
      const open = skyPanel.hidden;
      closePanels();
      if (open) { renderSkyChips(); skyPanel.hidden = false; btnSky.classList.add('on'); }
    });
    skyPanel.querySelector('.panel-close')?.addEventListener('click', closePanels);
  }

  // Subtle radial hover halo sprite + pointer cursor over tappable objects (zero material mutation).
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 64; haloCanvas.height = 64;
  const hg = haloCanvas.getContext('2d');
  const hgrad = hg.createRadialGradient(32, 32, 2, 32, 32, 30);
  hgrad.addColorStop(0, 'rgba(255,248,225,0.65)');
  hgrad.addColorStop(0.5, 'rgba(255,240,200,0.22)');
  hgrad.addColorStop(1, 'rgba(255,240,200,0)');
  hg.fillStyle = hgrad; hg.fillRect(0, 0, 64, 64);
  const hoverHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(haloCanvas),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  hoverHalo.scale.setScalar(0.32);
  hoverHalo.visible = false;
  scene.add(hoverHalo);
  let hoveringDrag = false;
  const clearHover = () => { hoverHalo.visible = false; renderer.domElement.style.cursor = ''; };
  renderer.domElement.addEventListener('pointerdown', () => { hoveringDrag = true; clearHover(); });
  window.addEventListener('pointerup', () => { hoveringDrag = false; });
  window.addEventListener('pointercancel', () => { hoveringDrag = false; });
  window.addEventListener('blur', () => { hoveringDrag = false; clearHover(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hoveringDrag = false; clearHover(); } });
  window.addEventListener('resize', clearHover);
  renderer.domElement.addEventListener('pointerleave', clearHover);
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (hoveringDrag || e.pointerType === 'touch') return;
    const hit = hitTest(e.clientX, e.clientY);
    renderer.domElement.style.cursor = hit ? 'pointer' : '';
    if (hit?.kind === 'target') {
      hoverHalo.position.copy(hit.point);
      hoverHalo.visible = true;
    } else {
      hoverHalo.visible = false;
    }
  });

  // Pack-driven camera shortcuts for points of interest (hidden if the room pack omits them).
  const bindShortcut = (id, pos, look) => {
    const btn = document.getElementById(id);
    if (!btn || !pos || !look) return;
    btn.hidden = false;
    btn.addEventListener('click', () => { closeUp = false; goTo(pos, look, 0, false); });
  };
  const winAnchor = RP.lights?.window?.anchor && r.anchors[RP.lights.window.anchor];
  if (winAnchor) {
    const wp = winAnchor.getWorldPosition(new THREE.Vector3());
    bindShortcut('view-window', new THREE.Vector3(wp.x - 2.65, wp.y + 0.08, wp.z + 0.85), new THREE.Vector3(wp.x + 0.35, wp.y - 0.14, wp.z));
  }
  if (RP.photos?.board?.at) {
    const [px, py, pz] = RP.photos.board.at;
    bindShortcut('view-photos', new THREE.Vector3(px, py + 0.14, pz + 1.85), new THREE.Vector3(px, py, pz));
  }
  if (RP.keepsakes?.board?.at) {
    const [kx, ky, kz] = RP.keepsakes.board.at;
    bindShortcut('view-keepsakes', new THREE.Vector3(kx, ky + 0.28, kz + 1.26), new THREE.Vector3(kx, ky, kz));
  }
  if (RP.stage) {
    controls.enableRotate = false;
    controls.enablePan = false;
    controls.enableZoom = false;
    const cb = document.getElementById('btn-closer');
    const rb = document.getElementById('btn-reset');
    if (cb) cb.hidden = true;
    if (rb) rb.hidden = true;
  }
  const firstPhotos = applyPhotos();
  computeHome();
  goHome(true);
  // the first hour is part of loading: apply sky first so seasonal look schedules take effect on load
  const hour = effectiveHour();
  applySky(hour);
  applyHour(hour, currentAct());
  lastKey = planKey(hour, nowPlan());
  update();
  pinnedCamera();
  // the first photos and the character's coat are part of loading: one that does not load fails it
  meter.mark('furnished');
  r.pictures?.then(() => meter.mark('pictures'), () => {});
  r.programs?.then(() => meter.mark('programs'), () => {});
  return Promise.all([firstPhotos, dressed, r.ready]);
}).then(() => {
  furnished = true;
  // the notice stays until a picture stands: the first takes longest
  return new Promise((drawn) => { requestAnimationFrame(() => requestAnimationFrame(drawn)); });
}).then(() => {
  meter.mark('shown');
  window.__museStatus = 'loaded';
  window.__museBoot?.done();
  keepNow();
}).catch(failed);

const clock = new THREE.Clock();
let frame = 0;
camGoal.currentOffset = 0;
let motionBroken = false;
// nothing is drawn behind the loading screen: a room without its pictures costs as much as one with them, and holds them up
let furnished = false;
const middle = new THREE.Vector3();
/** How far off the nearer of the character and what the camera looks at is (m). */
const nearest = () => Math.min(...[controls.target, characterGroup.getWorldPosition(middle)].map((p) => camera.position.distanceTo(p)));
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchmove', 'wheel']) window.addEventListener(type, () => room?.ease?.touch(), { capture: true, passive: true });
function animate() {
  requestAnimationFrame(animate);
  if (!furnished) return;
  if (room?.ease?.skip(performance.now() / 1000, camGoal.active || room.pace.busy || room.parts.running)) return;
  // a frame after the tab was hidden would otherwise jump the motion ahead
  const since = clock.getDelta();
  const resting = room?.ease?.resting ?? false;
  meter.tick(since, resting);
  const dt = Math.min(since, 0.1);
  if (room?.pace && (room.pace.stand(nearest()) || (!resting && room.pace.tick(since)) || room.parts.tick(since))) { fitPixels(); postfx.resize(); }
  frame++;
  if (director && !motionBroken) {
    try {
      director.update(dt);
    } catch (err) {
      motionBroken = true;
      brokeAfterLoad(err);
    }
  }
  if (camGoal.active && !RP.stage) {
    const k = 1 - Math.exp(-dt / 0.16);
    camera.position.lerp(camGoal.pos, k);
    controls.target.lerp(camGoal.look, k);
    camGoal.currentOffset += (camGoal.offset - camGoal.currentOffset) * k;
    applyOffset(camera, camGoal.currentOffset, window.innerWidth, window.innerHeight);
    if (camera.position.distanceTo(camGoal.pos) < 0.005) camGoal.active = false;
  }
  if (!RP.stage) controls.update();
  updateCharacterPresentation();
  if (room) {
    room.applyFog(camera);
    room.update?.(dt, camera);
  }
  if (frame % 30 === 0) update();
  // after the update that may have brought the food out: it is never drawn with the last meal's amounts
  serveMeal();
  if (postfx?.enabled) {
    try {
      const focusDist = camera.position.distanceTo(controls.target);
      postfx.render(scene, camera, {
        lookName: lastLookName ?? room?.lookForHour(effectiveHour()) ?? 'noon',
        focusDist,
        closeDist,
        closeUp,
        dt,
      });
    } catch (err) {
      console.warn('[postfx] falling back to direct render:', err);
      postfx.enabled = false;
      renderer.render(scene, camera);
    }
  } else {
    renderer.render(scene, camera);
  }
}
update();
animate();
