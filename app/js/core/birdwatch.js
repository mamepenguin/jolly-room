// The birds on the page: one comes of itself or is called, is looked up at, answers a tap and flies off.
// birds.js says when and which, flight.js how it moves, studio/birds.js what it looks like.
import * as THREE from 'three';
import { birdDay, birdNow, birdsAbout } from './birds.js';
import { makeVisit, FLY_IN } from './flight.js';
import { outingLine as oneLine } from './outing.js';
import { seededRandom } from './random.js';

const NOTICED = 0.5;      // s after it sits
const LOOK = 1;           // s between looks at the clock
const LEAST = 0.4;        // min: a visit with less left than this is not joined
const TOUCH = 24;         // px round its middle that take a tap at the least

/**
 * @param {object} how
 *   config: the behaviour pack's "birds"; seated: activities it does not leave to go and look; stand: the room pack's walk.stand; name: of the instance; random: a source of its own
 *   page: { date(), minute(), live(), ctx() }   minute: of the day, with its fraction; live: the page shows the present
 * @returns {object|null} null in a room without a wall to sit on
 */
export function makeBirdwatch({ config, room, director, camera, audio, seated, stand, name, random, page }) {
  const spot = room.bird && room.perch?.();
  if (!spot) return null;
  const perch = new THREE.Vector3(...spot.at), here = perch.clone(), size = new THREE.Vector3();
  // turned from the room a little to whoever looks at it as a whole
  const yaw = Math.atan2(-spot.out[0] + spot.along[0] * 0.75, -spot.out[2] + spot.along[2] * 0.75);
  const between = ([a, b]) => a + (b - a) * random();
  let visit = null;       // { kind, bird, path, t, seen, till, left }   till: the time of the visit up to which it is looked at
  let coming = null;      // s until the one that was called comes
  let calling = false;    // it is on its way to the window to call
  let clock = 0, day = null, held = false;
  const gone = new Set(); // starts of the day that are over with

  const lookUp = ({ clip = null, go = true } = {}) => director.watch(() => here, {
    errand: go && !seated.includes(director.activity) ? config.errand : null, clip,
    yaw: (place) => (stand[place] ? Math.atan2(perch.x - stand[place][0], perch.z - stand[place][1]) : undefined),
  });

  function come(kind, seconds, draw, sitting = false) {
    held = false;
    const path = makeVisit({ ...spot, yaw, stay: seconds, random: draw });
    visit = { kind, bird: room.bird(kind.shape), path, t: sitting ? FLY_IN : 0, seen: false, till: null };
    move(0);
  }

  function move(dt) {
    visit.t += dt;
    const { bird, path, t, kind } = visit, now = path.at(t);
    if (!now) { bird.remove(); visit = null; here.copy(perch); return; }
    bird.object.visible = true;
    bird.object.position.fromArray(now.position);
    bird.object.rotation.y = now.yaw;
    bird.pose(now.pose);
    bird.over(now.stage === 'sit' || t > FLY_IN * 0.8 && now.stage === 'in' ? now.position[1] - spot.at[1] : 1);
    here.copy(bird.object.position).setY(bird.object.position.y + bird.height * 0.5);
    if (now.stage !== 'sit') room.ease?.touch();
    // busy, it may see it later
    if (now.stage === 'sit' && !visit.seen && !calling && t > FLY_IN + NOTICED) {
      if (director.watching || lookUp()) {
        visit.seen = true;
        visit.till = t + between(config.watch);
        const line = oneLine(kind.notice, page.ctx(), random);
        if (line) director.sayText(line, { look: false });
      }
    }
    if (now.stage === 'out' && !visit.left) {
      visit.left = true;
      if (director.watching) director.watchEnd(config.bye ?? null);
      else if (visit.seen) lookUp({ clip: config.bye, go: false });
    } else if (visit.till !== null && t > visit.till) { visit.till = null; director.watchEnd(); }
  }

  function look() {
    const ctx = page.ctx(), about = birdsAbout(config, ctx);
    if (visit && !about) visit.path.leave(visit.t);
    if (coming !== null && !about) { coming = null; calling = false; director.watchEnd(); }
    if (!page.live()) return;
    const date = page.date(), minute = page.minute();
    if (day?.date !== date) { day = { date, visits: birdDay(config, date, name) }; gone.clear(); }
    for (const v of day.visits) {
      const into = minute - v.start;
      if (into < 0 || gone.has(v.start)) continue;
      gone.add(v.start);
      if (visit || coming !== null || !about || v.minutes - into < LEAST) continue;
      const draw = seededRandom(v.seed);
      // there already when the page opens in the middle of it
      come(birdNow(config, ctx, draw), (v.minutes - into) * 60, draw, into > 0.1);
    }
  }

  return {
    get here() { return visit && { id: visit.kind.id, shape: visit.kind.shape, stage: visit.path.at(visit.t)?.stage ?? null, position: here.toArray() }; },
    get coming() { return coming; },
    /** The day's visits, for tests. */
    day: (date) => birdDay(config, date, name),
    /** Whether one can be called now. */
    offered: (asleep = false) => Boolean(config.call && !visit && coming === null && !asleep && !director.away && !director.off && director.errand !== 'bring' && birdsAbout(config, page.ctx())),
    call() {
      if (!this.offered()) return false;
      coming = between(config.call.after);
      calling = true;
      const line = oneLine(config.call.lines, page.ctx(), random);
      if (line) director.sayText(line, { look: false });
      return true;
    },
    /** A kind now, or one that is about, for `seconds` (tests, pictures). */
    let(id = null, seconds = 60) {
      if (visit) { visit.bird.remove(); visit = null; }
      coming = null;
      const kind = id ? config.kinds.find((k) => k.id === id) : birdNow(config, page.ctx(), random);
      if (kind) come(kind, seconds, random);
      return Boolean(kind);
    },
    /** Shows its visit at t s from its beginning; `hold` stops it there (tests, pictures). */
    seek(t, hold = false) { if (visit) { visit.t = t; held = hold; move(0); } },
    /** A tap at (x, y) of the window: true when it was on the bird, which answers. */
    tap(x, y) {
      if (!visit || !visit.bird.shown() || visit.path.at(visit.t)?.stage !== 'sit') return false;
      const at = here.clone().project(camera), k = [window.innerWidth / 2, window.innerHeight / 2];
      if (at.z > 1) return false;
      const px = (at.x + 1) * k[0], py = (1 - at.y) * k[1];
      size.copy(here).setY(here.y + visit.bird.height * 0.5).project(camera);
      if (Math.hypot(x - px, y - py) > Math.max(TOUCH, Math.abs((1 - size.y) * k[1] - py) * 1.15)) return false;
      visit.path.poke(visit.t);
      audio.playBird(visit.kind.shape);
      const line = director.asleep ? null : oneLine(visit.kind.lines, page.ctx(), random);
      if (line) director.sayText(line, { point: here, look: !director.watching });
      return true;
    },
    update(dt) {
      if (calling && lookUp({ clip: config.call.clip ?? null })) calling = false;
      clock -= dt;
      if (clock <= 0) { clock = LOOK; look(); }
      if (coming !== null && (coming -= dt) <= 0) {
        coming = null;
        calling = false;
        const kind = birdNow(config, page.ctx(), random);
        if (kind) come(kind, between(config.minutes) * 60, random);
      }
      if (visit && !held) move(dt);
    },
  };
}
