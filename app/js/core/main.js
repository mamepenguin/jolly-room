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
import { checkContracts } from './contracts.js';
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
import { holds } from './rules.js';
import { makeLife, checkDay, dayInfo, clockText } from './life.js';
import { makeWeather, holdWeather, checkClimate, KINDS, SEASONS } from './weather.js';
import { makeRealWeather } from './real-weather.js';
import { leftAt, makeServing } from './meal.js';
import { makeMemories, checkMemories, checkRecall } from './memory.js';
import { makeKeepsakeItems, checkKeepsakeItems } from './keepsake.js';
import { resolveRoles } from './roles.js';
import { canCarry, checkOutings, makeOutingRecord, outingLine } from './outing.js';
import { checkBirds } from './birds.js';
import { makeCap } from './cap.js';
import { canDeliver, checkParcels } from './parcel.js';
import { makeBirdwatch } from './birdwatch.js';
import { cardSpot, clearSpot } from './cardspot.js';
import { makeShelf } from './shelf.js';
import { makeWalks } from './walks.js';
import { makeDeliveries } from './deliveries.js';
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
// ?parcel=<keepsake id> has that one come by parcel 3 s after the page opens, whatever the day
const PARCEL_PARAM = params.get('parcel');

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
  checkOutings(BP);
  checkBirds(BP);
  checkParcels(BP);
  roles = resolveRoles({ behavior: BP, room: RP, character: CP });
  // the rest of the core reads errands with their place found
  BP = { ...BP, motion: { ...BP.motion, errands: roles.errands } };
  life = makeLife(BP, weather, roles.ways);
  if (MP) {
    checkRecall(MP, BP, RP);
    checkMemories(MP, { ids: BP.activities.map((a) => a.id), needs: life.needNames, gestures: Object.keys(BP.memories.gestures ?? {}) });
    checkKeepsakeItems(MP, { ids: BP.activities.map((a) => a.id), needs: life.needNames, gestures: Object.keys(BP.memories.gestures ?? {}) });
  }
} catch (err) {
  failed(err);
  throw err;
}
document.title = I.title;
document.getElementById('btn-closer').textContent = I.ui.closer;

// the finished picture is laid over the whole canvas: it has no edges left to smooth
const renderer = new THREE.WebGLRenderer({ antialias: false });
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
// the memories, autonomy and the flow of gestures draw apart, so that the rest of a seeded run is the same with and without them
const memoryRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 1) : Math.random;
const autonomyRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 2) : Math.random;
const flowRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 3) : Math.random;
const walkRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 4) : Math.random;
const birdRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 5) : Math.random;
let walks = null;
const parcelRandom = params.get('seed') ? seededRandom(Number(params.get('seed')) + 6) : Math.random;
let deliveries = null;    // deliveries.js, or null without parcels
let birds = null;         // birdwatch.js, or null where none come
let shelf = null;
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
const actionQueue = makeActionQueue({ max: 3, onChange: (list) => { renderActionQueueFn?.(); if (list.length) deliveries?.hurry(); } });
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
  walks?.interrupt();
  deliveries?.interrupt();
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
// coming in it stands in for no activity: it faces whoever is looking, from the door and before the shelf
const bringing = () => director?.errand === 'bring';
// where an activity puts the character, and the way it faces there (rad)
function spotOf(act) {
  if (!standing(act)) return { point: placePoint(act.place), yaw: new THREE.Euler().setFromQuaternion(placeAnchor(act.place).getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y };
  const [x, z] = RP.walk.stand[act.place];
  return { point: new THREE.Vector3(x, RP.walk.floorY + (RP.walk.up?.[act.place] ?? 0), z), yaw: THREE.MathUtils.degToRad(RP.walk.face?.[act.place] ?? 0) };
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
function applyAccessories(hour, gently = false) {
  const put = (node, on) => room.put(node, on, gently);
  if (ACC_OVERRIDE !== null) {
    const on = ACC_OVERRIDE.split(',').map((n) => n.trim().toLowerCase());
    character.setAccessories(Object.fromEntries(
      Object.keys(character.accessories).map((n) => [n, on.includes(n.toLowerCase())])), put);
    return;
  }
  const ctx = conditionContext(hour, placedAct?.id, placedAct?.way);
  const also = leaving && conditionContext(leaving.hour, leaving.act.id, leaving.act.way);
  character.setAccessories(Object.fromEntries(
    Object.entries(CP.accessories ?? {}).map(([name, cond]) => [name, holds(cond, ctx) && (!also || holds(cond, also))])), put);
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

// how many recent memories a room without a board has
const RECENT_WITHOUT_BOARD = 5;
const recallArgs = () => [today(), room?.photos?.count ?? RECENT_WITHOUT_BOARD, skyNow()?.season ?? null];

// the photos of the plan's date: hung again only when the date brings other memories
function applyPhotos() {
  if (!memories || !room?.photos) return null;
  const list = memories.shown(...recallArgs());
  const key = list.map((m) => m.id).join('|');
  if (key === shownKey) return null;
  shownKey = key;
  shownMemories = list;
  return room.photos.set(list.map((m) => packFile(MP, m.photo)));
}

const findsNow = () => walks?.shelfView() ?? { find: null, held: false };
function applyKeepsakes() {
  if (!shelf) return null;
  const ctx = conditionContext(effectiveHour());
  const brought = findsNow(), { waiting = [], ...parcel } = deliveries?.shelfView(brought.find) ?? {};
  const apart = parcel.gift ? [...waiting, parcel.gift] : waiting;
  return shelf.show({ items: (n) => keepsakeItems?.shown(today(), ctx, n, apart) ?? [], ...brought, ...parcel });
}

const placeOfKeepsake = (k) => (k.parcel?.from ? `${k.name}（${k.parcel.from}から）` : k.name);
const CARD_SECONDS = 8;
let cardTimer = null;
const hideCard = () => { document.getElementById('memory-card').classList.remove('on'); clearTimeout(cardTimer); stale(); };
document.querySelector('#memory-card .close')?.addEventListener('click', (e) => {
  e.stopPropagation();
  hideCard();
});
const CARD_GAP = 28;
const FURNITURE_GAP = 12;
// the line goes along with the head as it nods and turns: a card right against it would come under it
const LINE_ROOM = 16;
// over a photo (under it when the time card is in the way): the character, and its line, are below the wall
function overPhoto(px, py, w, h) {
  const top = document.getElementById('time-display').getBoundingClientRect().bottom + 8;
  const above = py - CARD_GAP - h;
  return [Math.min(window.innerWidth - w - 8, Math.max(8, px - w / 2)), above >= top ? above : Math.max(top, py + CARD_GAP)];
}
/** Where a box is on screen, { left, top, right, bottom }; `matrix` when it is not of the world. */
function rectOf({ min, max }, matrix = null, view = camera) {
  const xs = [], ys = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const v = new THREE.Vector3(x, y, z);
    if (matrix) v.applyMatrix4(matrix);
    v.project(view);
    xs.push((v.x + 1) / 2 * window.innerWidth);
    ys.push((1 - v.y) / 2 * window.innerHeight);
  }
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
// the cards and buttons that stay over the picture
const OVER_PICTURE = ['#time-display', '#action-queue', '#ui-bottom .btn-row', '#ui-bottom .time-tabs', '#weather-chip', '#view-shortcuts'];
/** Where each of those that is showing is on screen. */
const overPicture = () => OVER_PICTURE.map((s) => document.querySelector(s)?.getBoundingClientRect()).filter((r) => r?.width && r.height);
// the same for what is placed every frame: measured again only when one of them or the window changed size
let measured = null;
const stale = () => { measured = null; };
const resized = new ResizeObserver(stale);
for (const el of OVER_PICTURE.map((s) => document.querySelector(s))) if (el) resized.observe(el);
window.addEventListener('resize', stale);
// the line gives way to the card: the card is by what was tapped, and off it would lie on what is tapped next
const cardRect = () => document.querySelector('#memory-card.on')?.getBoundingClientRect();
const overPictureKept = (anew) => { if (anew) stale(); return (measured ??= [...overPicture(), cardRect()].filter(Boolean)); };
function furnitureRect(hit) {
  const named = new RegExp(RP.targets[hit.id]);
  let node = hit.node;
  while (node.parent && !named.test(node.name)) node = node.parent;
  return rectOf(new THREE.Box3().setFromObject(node));
}
function characterRect() {
  const [min, max] = CP.body.bodyBox.map((v) => new THREE.Vector3(...v));
  return rectOf({ min, max }, characterGroup.matrixWorld);
}
// furniture stands anywhere: the first side of it where the card covers neither the line, the time nor the buttons,
// clear of the whole of it before clear of the tapped point alone, and of the character where any side allows
const besideFurniture = (hit) => (px, py, w, h) => {
  const within = (v, size, most) => Math.min(most - size - 8, Math.max(8, v));
  const cx = within(px - w / 2, w, window.innerWidth), cy = within(py - h / 2, h, window.innerHeight);
  const around = (s, by = 0) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r && { left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by };
  };
  const line = around('#bubble.on', LINE_ROOM);
  const taken = [line, ...overPicture()].filter(Boolean);
  const covers = ([x, y], r) => x < r.right && x + w > r.left && y < r.bottom && y + h > r.top;
  const free = ([x, y]) => x >= 8 && y >= 8 && x + w <= window.innerWidth - 8 && y + h <= window.innerHeight - 8
    && !taken.some((r) => covers([x, y], r));
  const above = [cx, py - CARD_GAP - h];
  const f = furnitureRect(hit), fx = within((f.left + f.right - w) / 2, w, window.innerWidth), fy = within(f.top, h, window.innerHeight);
  const spots = [
    [fx, f.top - FURNITURE_GAP - h], [fx, f.bottom + FURNITURE_GAP], [f.left - FURNITURE_GAP - w, fy], [f.right + FURNITURE_GAP, fy],
    above, [cx, py + CARD_GAP], [px - CARD_GAP - w, cy], [px + CARD_GAP, cy],
  ];
  // with no side free, still above: as much higher as the line asks, where the screen lets it
  if (line) spots.push([cx, Math.min(above[1], line.top - h)]);
  const open = spots.filter(free), who = characterRect();
  return open.find((s) => !covers(s, who)) ?? open[0] ?? [cx, within(above[1], h, window.innerHeight)];
};
// clear of the whole of a small thing in the room, a box of the world
const besideThing = (box) => (px, py, w, h) => cardSpot(rectOf(box), { w, h }, {
  width: window.innerWidth,
  top: document.getElementById('time-display').getBoundingClientRect().bottom + 8,
  bottom: document.getElementById('ui-bottom').getBoundingClientRect().top - 8,
}, 8);
// where `place` puts a card, or, with the line that was just said there, the nearest spot clear of it, the buttons and `box`
const besideLine = (place, box) => (px, py, w, h) => {
  const at = place(px, py, w, h), r = document.querySelector('#bubble.on')?.getBoundingClientRect();
  if (!r) return at;
  const line = { left: r.left - LINE_ROOM, top: r.top - LINE_ROOM, right: r.right + LINE_ROOM, bottom: r.bottom + LINE_ROOM };
  if (at[0] >= line.right || at[0] + w <= line.left || at[1] >= line.bottom || at[1] + h <= line.top) return at;
  return clearSpot(at, { w, h }, [line, ...overPicture(), rectOf(box)], { width: window.innerWidth, height: window.innerHeight }, null).spot;
};
// the day, place and diary words of a memory, by what was tapped
function showCard(m, point, place = overPhoto) {
  const el = document.getElementById('memory-card');
  const [y, mo, d] = m.date.split('-').map(Number);
  el.querySelector('.date').textContent = `${y}年${mo}月${d}日`;
  el.querySelector('.place').textContent = m.place ?? '';
  el.querySelector('.text').textContent = m.text;
  const v = point.clone().project(camera);
  const px = (v.x + 1) / 2 * window.innerWidth, py = (1 - v.y) / 2 * window.innerHeight;
  const [x, yPos] = place(px, py, el.offsetWidth, el.offsetHeight);
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(yPos)}px)`;
  el.classList.add('on');
  stale();
  clearTimeout(cardTimer);
  cardTimer = setTimeout(hideCard, CARD_SECONDS * 1000);
}

function tapParcel(x, y) {
  if (!deliveries?.tap(x, y)) return false;
  closeActionMenuFn?.();
  hideCard();
  return true;
}

function tapBird(x, y) {
  if (!birds?.tap(x, y)) return false;
  closeActionMenuFn?.();
  hideCard();
  return true;
}

// a tap: a photo or keepsake shows its card and the character answers; anything else opens the
// context action menu on real user taps, or falls back to direct reaction
function onTap(hit, opts = {}) {
  const kSlot = hit?.kind === 'target' && room?.keepsakes ? room.keepsakes.slotOf(hit.node) : -1;
  const on = kSlot >= 0 ? shelf.at(kSlot) : null;
  if (on?.find) {
    closeActionMenuFn?.();
    audio.playTap();
    const point = room.keepsakes.pointOf(kSlot);
    hideCard();
    director.sayText(outingLine(on.find.lines, conditionContext(effectiveHour(), director.activity ?? undefined), walkRandom), { point });
    const box = room.keepsakes.thingAt(kSlot);
    showCard({ date: today().key, place: on.find.name, text: on.find.text }, point, besideLine(besideThing(box), box));
    return { ...hit, find: on.find.id };
  }
  const k = on?.item;
  if (k) {
    closeActionMenuFn?.();
    audio.playTap();
    const point = room.keepsakes.pointOf(kSlot);
    showCard({ date: k.date, place: placeOfKeepsake(k), text: k.text }, point);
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
    walks?.sync();
    deliveries?.sync();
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
    // brought in, it goes on from where it stands: the arrival there takes the camera along
    if (closeUp && (stage === 'use' || stage === 'show' || (!stage && !director.off))) goClose();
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
  const moves = prev && (prev.place !== act.place || prev.pose !== act.pose || Boolean(director.errand) || director.off);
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
    room.setState(shared(leaving.act.roomState, act.roomState), true);
    applyAccessories(hour, true);
    director.goTo(act, () => {
      leaving = null;
      room.setState(placedAct.roomState ?? [], true);
      applyAccessories(effectiveHour(), true);
      if (closeUp) goClose();
    });
  } else if (director.walking) {
    // another activity at the walk's goal: the arrival applies the room and accessories
    director.setActivity(act);
  } else {
    room.setState(act.roomState ?? [], true);
    applyAccessories(hour, true);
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

// the three slots of the shelf, each with the margin that takes a tap, and what stands in place of a card
function shelfBox() {
  const { size: [w, h], border, reach = 0 } = RP.keepsakes.item, box = new THREE.Box3();
  for (let i = 0; i < room.keepsakes.count; i++) {
    const { position, quaternion } = room.keepsakes.baseOf(i);
    for (const x of [-1, 1]) for (const y of [-reach, h + 3 * border + reach]) {
      box.expandByPoint(new THREE.Vector3(x * (w / 2 + border + reach), y, 0).applyQuaternion(quaternion).add(position));
    }
    const thing = room.keepsakes.thingAt(i);
    if (thing) box.union(thing);
  }
  return box;
}

// The shelf from close by; where the window does not show all of it clear of the cards and buttons from
// there, from as much farther as it takes, along the same line.
function shelfView() {
  const { at, yawDeg } = RP.keepsakes.board, yaw = THREE.MathUtils.degToRad(yawDeg);
  const up = 0.28, out = 1.26;
  const target = new THREE.Vector3(...at);
  const near = { position: new THREE.Vector3(Math.sin(yaw) * out, up, Math.cos(yaw) * out).add(target), target, offset: 0 };
  // a room with drawing code of its own need not say where its slots are
  if (!room.keepsakes?.baseOf) return near;
  const probe = camera.clone();
  probe.clearViewOffset();
  probe.position.copy(near.position);
  probe.lookAt(target);
  probe.updateMatrixWorld();
  const box = shelfBox(), r = rectOf(box, null, probe);
  const clear = r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight
    && !overPicture().some((u) => r.left < u.right && r.right > u.left && r.top < u.bottom && r.bottom > u.top);
  if (clear) return near;
  const fit = fitBox(camera, box, { azimuthDeg: yawDeg, elevationDeg: THREE.MathUtils.radToDeg(Math.atan2(up, out)),
    nearest: Math.hypot(up, out), ...uiFractions() });
  return { position: fit.position, target: fit.target, offset: fit.offsetNdcY };
}

// a box in the character's own space, seen from azimuth/elevation measured from the way it faces
function characterView(boxCorners, azRel, el) {
  characterGroup.updateMatrixWorld(true);
  // on its way in through the door: seen from the room on the sill, as it faces while it comes
  const entering = bringing() && director.errandStage === 'in' ? spotOf(liveActNow()) : null;
  const yaw = entering ? entering.yaw + Math.PI : bringing()
    ? new THREE.Euler().setFromQuaternion(characterGroup.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y
    : spotOf(errandSpot() ?? liveActNow()).yaw;
  const placed = entering ? new THREE.Matrix4().makeRotationY(yaw).scale(characterGroup.scale).setPosition(director.sill[0], characterGroup.position.y, director.sill[1]) : characterGroup.matrixWorld;
  const pts = [];
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
    pts.push(new THREE.Vector3(boxCorners[x][0], boxCorners[y][1], boxCorners[z][2]).applyMatrix4(placed));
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
  const c = (e ? e.close : bringing() ? null : act.close && firstHolding(act.close, conditionContext(effectiveHour(), act.id))) ?? I.framing.close;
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
  document.getElementById('activity-line').textContent = `いま：${walks?.returning ? '帰ってきたところ' : userAction ? userAction.item.label : labelOf(autoAction?.act ?? plan.act)}`;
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

// a new size has emptied the canvas: the next refresh has to draw it, or the page shows through
let emptied = false;
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  fitPixels();
  emptied = true;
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

const loadGLB = (url) => loadModel(new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_DECODER)).setMeshoptDecoder(MeshoptDecoder), url);

let hiddenSince = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenSince = true; return; }
  if (hiddenSince) deliveries?.recount();
  hiddenSince = false;
  if (furnished) update();
});

/** What walks.js needs of the page: the walk is the user's action while it lasts. */
const walkPage = {
  today: () => today().key,
  live: () => previewMinute === null && !DATE_PARAM,
  busy: () => Boolean(deliveries?.busy),
  ctx: () => conditionContext(effectiveHour()),
  current: () => (userAction?.item.kind === 'outing' ? userAction : null),
  take(item, act, { instant = false } = {}) {
    userAction = { item, act, endsAt: Infinity };
    autoAction = null;
    autonomySystem?.scheduleNext();
    const hour = effectiveHour();
    if (!instant) {
      moodSystem.recordActivity(act.id, act.way);
      logEvent(item.asked, 'user');
    }
    transitionToAct(hour, act, { instant });
    appliedHour = hour;
    renderActionQueueFn?.();
    updateUI(hour, nowPlan());
  },
  drop() {
    // back in sight first: what waits in the queue may be another walk
    appliedHour = effectiveHour();
    transitionToAct(appliedHour, currentAct(), { instant: true });
    finishUserActionFn?.();
  },
  finish: () => finishUserActionFn?.(),
  render() {
    renderActionQueueFn?.();
    updateUI(effectiveHour(), nowPlan());
    applyKeepsakes()?.catch(brokeAfterLoad);
  },
};

/** What deliveries.js needs of the page: the parcel is the user's action while it lasts. */
const parcelPage = {
  today,
  live: walkPage.live,
  ctx: walkPage.ctx,
  free(any) {
    if (userAction || director.away || director.off || director.walking || director.errand || director.frozen) return false;
    const act = liveActNow();
    return any || !(isAsleepAct(act) || isProtectedAct(act, effectiveMinute()));
  },
  current: () => userAction,
  queued: () => actionQueue.list().length > 0,
  eye: () => home.position,
  finds: findsNow,
  rectOf: (box) => rectOf(box),
  take(item, act) {
    userAction = { item, act, endsAt: Infinity };
    autoAction = null;
    autonomySystem?.scheduleNext();
    logEvent(item.label);
    appliedHour = effectiveHour();
    transitionToAct(appliedHour, act);
    renderActionQueueFn?.();
    updateUI(appliedHour, nowPlan());
    return userAction;
  },
  finish: walkPage.finish,
  render: walkPage.render,
  show: applyKeepsakes,
};

installHooks({
  THREE, renderer, scene, camera, controls, characterGroup, camGoal, cfg,
  get: () => ({ walks, deliveries, birds, shelf, room, mealStep, character, director, rig, props, behavior: BP, home, closeUp, look: room?.lookForHour(effectiveHour()), activity: currentAct() }),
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
  tap: (x, y) => { if (tapParcel(x, y)) return { kind: 'parcel' }; if (tapBird(x, y)) return { kind: 'bird', id: birds.here.id }; const hit = onTap(hitTestRef?.(x, y) ?? null); return hit && { kind: hit.kind, id: hit.id, memory: hit.memory }; },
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
        room.setState(shared(prev?.roomState, a.roomState), true);
        applyAccessories(effectiveHour(), true);
        director.goTo(a, () => {
          room.setState(placedAct.roomState ?? [], true);
          applyAccessories(effectiveHour(), true);
        });
      } else {
        room.setState(a.roomState ?? [], true);
        applyAccessories(effectiveHour(), true);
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
  checkContracts({ instance: I, character: CP, room: RP, behavior: BP, roles, needs: life.needNames, places: Object.keys(room.places), decorates: Boolean(room.setSky), hasPart: (rx) => Boolean(findNode(room.root, rx)) });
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
    behavior: BP, character: c, arms: CP.reach?.arms, rig, props, group: characterGroup, room: { pack: RP, places: r.places, swivels: r.swivels, narrow: r.narrow, high: r.high, door: r.door, quilt: r.quilt }, camera,
    bubble: makeBubble(document.getElementById('bubble'), camera, overPictureKept, () => (cardRect() ? [characterRect()] : [])), random, flowRandom,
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
      talk: (ctx) => { const m = memories.recall(...recallArgs(), ctx, memoryRandom, BP.memories); return m && memories.line(m, ctx, memoryRandom); },
      anniversary: () => memories.anniversary(today(), memoryRandom),
      visit: (ctx) => {
        const m = memories.pick(shownMemories, ctx, memoryRandom, BP.memories.fit);
        if (!m) return null;
        const pickClip = (v) => (Array.isArray(v) ? v[Math.floor(memoryRandom() * v.length)] : v);
        const clips = memories.move(m, memoryRandom).map((g) => pickClip(BP.memories.gestures[g]));
        return { id: m.id, point: room.photos.pointOf(shownMemories.indexOf(m)), line: memories.line(m, ctx, memoryRandom), clips };
      },
    },
  });
  const packs = { instance: I, room: RP, character: CP, behavior: BP };
  const hand = canCarry(BP, RP) ? BP.outings.carry.slot : canDeliver(BP, RP) ? BP.parcels.carry.slot : null;
  shelf = room.keepsakes ? makeShelf({ packs, held: hand, room, urlOf: (photo) => packFile(MP, photo) }) : null;
  walks = BP.outings ? makeWalks({
    packs, director, room, camera, shelf, random: walkRandom, page: walkPage,
    way: roles.ways.get(BP.outings.activity)?.[0],
    record: makeOutingRecord({
      config: BP.outings, name: I.name ?? 'muse',
      storage: DATE_PARAM ? null : (() => { try { return window.localStorage; } catch { return null; } })(),
    }),
  }) : null;
  deliveries = BP.parcels ? makeDeliveries({
    packs, items: MP?.keepsakes ?? [], test: DATE_PARAM || AT_PARAM ? null : PARCEL_PARAM, random: parcelRandom,
    way: roles.ways.get(BP.parcels.activity)?.find((w) => w.away), name: I.name ?? 'muse',
    storage: DATE_PARAM ? null : (() => { try { return window.localStorage; } catch { return null; } })(),
    director, room, audio, shelf, urlOf: (photo) => packFile(MP, photo), page: parcelPage,
  }) : null;
  birds = BP.birds ? makeBirdwatch({
    config: BP.birds, seated: BP.autonomy?.protected ?? [], stand: RP.walk?.stand ?? {}, name: I.name ?? 'muse', room, director, camera, audio, random: birdRandom,
    page: {
      date: () => today().key,
      minute: () => effectiveMinute() + clockAt().second / 60,
      live: walkPage.live,
      ctx: () => conditionContext(effectiveHour()),
    },
  }) : null;
  const hitTest = hitTestRef = makeHitTest({ camera, characterGroup, bodyBox: CP.body.bodyBox, roomRoot: r.root, targets: RP.targets });
  listenTaps(renderer.domElement, (x, y) => {
    if (suppressPointerId !== null) return;
    if (tapParcel(x, y) || tapBird(x, y)) return;
    onTap(hitTest(x, y), { x, y, showMenu: true });
  });
  listenPet(renderer.domElement, hitTest.onBody, () => { audio.playPet(); director?.pet?.(); });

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
    // on the way in there is nothing left to call off
    const active = walks?.returning ? null : userAction;
    if (!active && !queued.length) {
      actionQueueEl.hidden = true;
      return;
    }
    actionQueueEl.hidden = false;
    if (active) {
      const chip = document.createElement('div');
      chip.className = 'aq-chip active';
      const lbl = document.createElement('span');
      lbl.textContent = active.item.label;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'aq-cancel';
      cancel.setAttribute('aria-label', 'やめる');
      cancel.textContent = '×';
      cancel.addEventListener('click', (e) => {
        e.stopPropagation();
        if (active.item.kind === 'outing') walks.cancel();
        else if (active.item.kind === 'parcel') deliveries.cancel();
        else finishUserAction({ grantBuff: false });
      });
      chip.append(lbl, ...(active.item.kind !== 'parcel' || deliveries.canCancel ? [cancel] : []));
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

  const runActivityNow = (item, said = null) => {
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
    const line = said ?? pickLine(item.lines, ctx);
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
    let refused = null;
    for (let next = actionQueue.shift(); next; next = actionQueue.shift()) {
      if (next.kind !== 'outing') {
        runActivityNow(next, refused);
        return true;
      }
      if (walks.start(next)) return true;
      refused = 'お散歩はまた今度ね';
    }
    renderActionQueue();
    autonomySystem?.scheduleNext();
    lastKey = '';
    update();
    // after update(): until it sets off, the character may still be out of sight
    if (refused) director.sayText(refused);
    return true;
  };
  finishUserActionFn = finishUserAction;

  // what a memory's lines are judged against when one is asked for: the same for the button and for its press
  const askContext = () => conditionContext(effectiveHour(), placedAct?.id, placedAct?.way);
  const askItems = (hit) => (hit.kind === 'target' && BP.memories?.ask && !director.asleep && !director.away && memories?.askable(hit.id, today(), askContext())
    ? [{ id: 'memories.ask', kind: 'askMemory', label: BP.memories.ask.label }]
    : []);

  const chooseAction = (id) => {
    const item = currentMenuItems.find((x) => x.id === id);
    const hit = currentMenuHit;
    if (!item) return false;
    if (item.kind === 'outing') {
      showMenuItems(BP.outings.places.map((p) => ({ id: p.id, label: p.label, kind: 'place' })));
      return true;
    }
    closeActionMenu();
    if (item.kind === 'bird') {
      if (!birds?.call()) return false;
      audio.playTap();
      logEvent(item.label, 'user');
      return true;
    }
    if (item.kind === 'place') {
      if (!walks.offered()) return false;
      const walk = walks.itemOf(item.id);
      if (!userAction) return walks.start(walk);
      if (actionQueue.enqueue(walk)) return true;
      director.sayText('いま予定がいっぱいだよ');
      return false;
    }
    const ctx = conditionContext(effectiveHour(), placedAct?.id, placedAct?.way);
    if (item.kind === 'askMemory') {
      const m = memories.ask(hit.id, today(), ctx, memoryRandom, BP.memories);
      if (!m) return false;
      audio.playTap();
      hideCard();
      director.sayText(memories.line(m, ctx, memoryRandom), { clip: BP.memories.ask.clip ?? null, point: hit.point });
      // after the line: the card keeps clear of where it stands
      showCard(m, hit.point, besideFurniture(hit));
      return true;
    }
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

  const showMenuItems = (items) => {
    currentMenuItems = items;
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
  };

  const openActionMenu = (hit, x, y) => {
    if (!BP.interactions || !actionMenu || !actionMenuList) return false;
    // where an invited walk took the character there is nobody to ask
    if (hit.kind === 'character' && director.away && userAction) return false;
    const liveAct = userAction?.act ?? placedAct ?? currentAct();
    const ctx = conditionContext(effectiveHour(), liveAct?.id, liveAct?.way);
    const items = resolveActions({
      config: BP.interactions,
      hit,
      ctx,
      asleep: isAsleepAct(liveAct),
      roles,
      outing: walks?.offered(isAsleepAct(liveAct)) ?? false,
      bird: birds?.offered(isAsleepAct(liveAct)) ?? false,
      extra: askItems(hit),
    });
    if (!items.length) return false;
    closePanels();
    currentMenuHit = hit;
    const title = isAsleepAct(liveAct)
      ? 'すやすや…'
      : (hit.kind === 'character' ? (I.name ?? 'Jolly') : (RP.targetsLabel?.[hit.id] ?? 'できること'));
    actionMenuTitle.textContent = title;
    showMenuItems(items);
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
    const entries = [...(memories?.recent(...recallArgs()) ?? []), ...(shelf?.items() ?? []).map((k) => ({ date: k.date, place: placeOfKeepsake(k), text: k.text }))];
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
        meta.textContent = [e.date, e.place].filter(Boolean).join('・');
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
  // view(): { position, target, offset } as the window is at the click
  const bindShortcut = (id, view) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.hidden = false;
    btn.addEventListener('click', () => { closeUp = false; const v = view(); goTo(v.position, v.target, v.offset, false); });
  };
  const fixed = (position, target) => () => ({ position, target, offset: 0 });
  const winAnchor = RP.lights?.window?.anchor && r.anchors[RP.lights.window.anchor];
  if (winAnchor) {
    const wp = winAnchor.getWorldPosition(new THREE.Vector3());
    bindShortcut('view-window', fixed(new THREE.Vector3(wp.x - 2.65, wp.y + 0.08, wp.z + 0.85), new THREE.Vector3(wp.x + 0.35, wp.y - 0.14, wp.z)));
  }
  if (RP.photos?.board?.at) {
    const [px, py, pz] = RP.photos.board.at;
    bindShortcut('view-photos', fixed(new THREE.Vector3(px, py + 0.14, pz + 1.85), new THREE.Vector3(px, py, pz)));
  }
  if (RP.keepsakes?.board?.at) bindShortcut('view-keepsakes', shelfView);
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
const fingers = new Set();
let wasStalled = false, refit = false;
const cap = makeCap();
window.addEventListener('pointerdown', (e) => fingers.add(e.pointerId), { capture: true, passive: true });
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => fingers.delete(e.pointerId), { capture: true, passive: true });
function animate(now) {
  requestAnimationFrame(animate);
  if (!furnished) return;
  // asked at every refresh, also the ones left out below: it goes by the rate of the screen
  const stalled = room?.stall?.holds(performance.now(), { view: camera.position.toArray(), held: fingers.size > 0, far: nearest(), walking: Boolean(director?.walking), measuring: room.parts.running });
  if (stalled && !wasStalled && room.pace.rested()) refit = true;
  wasStalled = stalled;
  // the ease first: it takes the uneven pauses the cap leaves at 90 Hz for a device that is late, and would end its rest
  // the parts are measured without the cap: what one costs would not show at 60 frames a second
  const leftOut = room?.ease?.skip(performance.now() / 1000, camGoal.active || room.pace.busy || room.parts.running) || (cap.skip(now) && !room?.parts?.running);
  if (leftOut && !emptied) return;
  // a frame after the tab was hidden would otherwise jump the motion ahead
  const since = clock.getDelta();
  if (stalled) return;
  emptied = false;
  // resizing clears the canvas: only in a frame that draws it again
  if (refit) { refit = false; fitPixels(); postfx.resize(); }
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
  birds?.update(dt);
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
animate(performance.now());
