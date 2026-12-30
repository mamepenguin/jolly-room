// A parcel on the page: the knock, the way out and in with it, the wait on the floor for a tap, and what the shelf
// holds of it. parcel.js says which comes and keeps the record; bringing.js and director.js move the character.
import * as THREE from 'three';
import { bringParcel, planParcel } from './bringing.js';
import { canDeliver, makeParcelRecord, parcelDue, parcelLines, parcelsWaiting } from './parcel.js';
import { touches } from './interact.js';

const TEST_AFTER = 3;   // s

/**
 * @param {object} how
 *   packs: { instance, room, character, behavior }, the behaviour pack having "parcels"; items: the memory pack's keepsakes;
 *   storage, name: as makeParcelRecord() has them; test: the id of a keepsake that comes whatever the day and the record, or null;
 *   random: a source of its own; way: how the activity it is fetched by is done in this room, or undefined;
 *   director, room, audio, shelf (makeShelf, or null without one); urlOf: a memory pack's photo as an address;
 *   page: { today(): { key }, live(), ctx(), free(any), current(), queued(), eye(), finds(), rectOf(box), take(item, act), finish(), render(), show() }
 *     free: nothing else is under way, nor (unless any) does the character sleep or do what is not broken off;
 *     queued: something was asked for meanwhile; eye: where the room is looked at from at home;
 *     finds: walks.js shelfView(); show: sets the shelf, a promise or null
 */
export function makeDeliveries({ packs, items, storage, name, test, random, way, director, room, audio, shelf, urlOf, page }) {
  const { behavior } = packs, config = behavior.parcels;
  const asked = test === null ? null : items.find((k) => k.id === test && k.parcel);
  if (test !== null && !asked) throw new Error(`?parcel=${test}: no keepsake of the memory pack has that id and a "parcel"`);
  const act = way && { ...way, quiet: true };
  const record = makeParcelRecord({ storage, name, ids: items.map((k) => k.id) });
  const pretended = new Map();   // opened for a test: not written down
  const made = Boolean(act?.away && shelf && room.parcel && room.card && packs.character.reach?.stand && canDeliver(behavior, packs.room) && (asked || record.usable));

  let now = null;       // { item, action, lines, card, begun, shown } from the knock until it is on the shelf
  let since = null;     // { at: ms, wait: s } the page has been looked at for
  let refused = false;  // called off, or the test's has come: none any more on this page
  let over = null;      // what a walk had brought when the last one was set beside it
  let fits = null;      // whether there is floor to set one down on

  const opened = () => new Map([...record.opened(), ...pretended]);
  const plan = (slot) => planParcel({ packs, room, eye: page.eye(), from: act.place, slot, carry: config.carry, outside: director.goesOut(act.place) });
  const comes = () => made && (fits ??= Boolean(plan(shelf.giftSlot(false))));
  const waiting = () => {
    if (!made || !page.live()) return [];
    const list = asked ? (pretended.has(asked.id) ? [] : [asked]) : parcelsWaiting(items, { date: page.today(), opened: opened() });
    return list.length && comes() ? list : [];
  };
  const stage = () => (!now ? null : !now.card ? (director.away ? 'outside' : 'leaving') : now.begun ? 'open' : director.parcelWaits ? 'waits' : 'carried');

  // the card in the hand goes once the shelf shows it
  function settle() {
    const { item, card, begun } = now;
    now = null;
    if (!card) return;
    if (!begun) { card.remove(); return; }
    if (card.picture()) shelf.receive(item, card.picture());
    const away = () => card.remove();
    (page.show() ?? Promise.resolve()).then(away, away);
  }
  const arrived = () => { settle(); page.finish(); };

  function knock(item) {
    now = { item, action: null, lines: parcelLines(config, item, page.ctx(), random), card: null, box: null, begun: false, shown: null };
    audio.playKnock();
    now.action = page.take({ id: 'parcel', kind: 'parcel', label: '小包が届いた' }, act);
    if (now.lines.knock) director.sayText(now.lines.knock, { look: false });
  }

  function comeIn() {
    const { item, lines } = now, view = page.finds(), slot = shelf.giftSlot(view.held), planned = plan(slot);
    if (!planned) {
      fits = false;
      now = null;
      page.finish();
      return;
    }
    const mine = now;
    const it = bringParcel({
      packs, room, director, from: act.place, slot, carry: config.carry, plan: planned, lines, wait: config.wait,
      item: item.photo ? { photo: urlOf(item.photo) } : { icon: item.icon },
      opens() {
        mine.begun = true;
        if (asked) { pretended.set(item.id, page.today().key); refused = true; } else record.open(item.id, page.today());
      },
      then: arrived,
    });
    if (!it) return;
    now.card = it.card;
    now.box = it.box;
    // the shelf says so itself when it loads the picture
    it.card.ready.catch(() => {});
    over = view.find;
    if (page.queued()) director.openParcel();
  }

  function begin() {
    if (refused || !page.free(Boolean(asked))) return;
    if (asked && !comes()) {
      refused = true;
      console.warn(`?parcel=${test}: no parcel can come in this room (${made ? 'there is no floor to set it down on' : 'a place, a move or the shelf is missing: ARCHITECTURE.md, "parcels"'})`);
    }
    if (!waiting().length) return;
    const item = asked ?? parcelDue(config, items, { date: page.today(), ctx: page.ctx(), opened: opened() });
    if (item) knock(item);
  }

  return {
    get busy() { return Boolean(now); },
    /** Whether it can be called off now: before going out of the door, and while the parcel waits on the floor. */
    get canCancel() { return ['leaving', 'waits'].includes(stage()); },
    /** Makes the page agree with where it stands: now and then. */
    sync() {
      if (!page.live()) return;
      if (!now) {
        since ??= { at: Date.now(), wait: asked ? TEST_AFTER : config.after[0] + random() * (config.after[1] - config.after[0]) };
        if (Date.now() - since.at >= since.wait * 1000) begin();
      } else if (now.card) {
        if (director.errand !== 'bring') arrived();
      } else if (page.current() !== now.action) now = null;
      else if (director.away) comeIn();
      if (now && now.shown !== stage()) { now.shown = stage(); page.render(); }
    },
    /** The page is looked at anew: the seconds to the knock begin again. */
    recount() { since = null; },
    /** Something was asked for: a parcel that is in the room is opened without waiting. */
    hurry() { if (now?.card) director.openParcel(); },
    /** Calls it off; it comes again when the page is opened next. */
    cancel() {
      if (!this.canCancel) return;
      refused = true;
      if (now.card) { director.dismissParcel(); return; }
      now = null;
      page.finish();
    },
    /** Another time is to be shown: opened, it is on the shelf; else it comes again after that. */
    interrupt() {
      since = null;
      if (now) settle();
    },
    /** A tap at (x, y) of the window: true when it was on the parcel on the floor, which is opened. */
    tap(x, y) {
      if (!now?.box || !director.parcelWaits || !touches(page.rectOf(new THREE.Box3().setFromObject(now.box.object)), x, y)) return false;
      audio.playTap();
      return director.openParcel();
    },
    /** What the shelf holds of the parcels, as makeShelf's show() takes it; find: what a walk brought, as it stands there. */
    shelfView(find) {
      const taken = now && stage() !== 'leaving' ? now.item : null, days = opened(), today = page.today().key;
      const gift = taken ?? items.findLast((k) => pretended.has(k.id)) ?? items.find((k) => days.get(k.id) === today) ?? null;
      return { waiting: waiting(), gift, coming: Boolean(taken), first: Boolean(taken || (find && find === over)) };
    },
    /** For checks. */
    state: () => ({ stage: stage(), item: now?.item.id ?? null, waiting: waiting().map((k) => k.id), refused, fits }),
  };
}
