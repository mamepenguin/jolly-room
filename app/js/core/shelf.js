// The shelf: the memory pack's things in the slots, what a walk brought home standing in one of them, and in one
// what came by parcel today.
// Every slot follows from what show() is told, so nothing has to be remembered about what stood there before.
import { easiestSlot } from './bringing.js';

/**
 * @param {{ packs: { room: object, character: object, behavior: object }, held: string, room: object, urlOf: (photo: string) => string }} where
 *   held: the prop slot (motion.props) things are set there with; room: the room as built, with "keepsakes"; urlOf: a memory pack's photo as an address
 */
export function makeShelf({ packs, held: hand, room, urlOf }) {
  const shelf = room.keepsakes;
  let cards = [];        // the memory pack's thing in each slot, or null
  let stands = null;     // { find, prop }: what a walk brought, on the shelf
  let key = null;
  let spot = null;
  let given = null;      // { item, picture }: a card whose picture is loaded already
  const slot = () => (spot ??= easiestSlot(packs, shelf, hand));
  // the slots of a find and of what came by parcel, -1 for none; both on the only slot, `first` has the parcel's there
  const layout = ({ held, gift, first }) => {
    if (!held) return { find: -1, gift: gift ? slot() : -1 };
    const left = Array.from({ length: shelf.count }, (_, i) => i).find((i) => i !== slot());
    if (gift && left === undefined && first) return { find: -1, gift: slot() };
    return { find: slot(), gift: gift ? left ?? -1 : -1 };
  };
  const takeAway = () => { stands?.prop.remove(); stands = null; };
  const stand = (find) => {
    const prop = room.find(find.shape);
    prop.rest = room.onShelf(prop, shelf.baseOf(slot()));
    prop.object.position.copy(prop.rest.position);
    prop.object.quaternion.copy(prop.rest.quaternion);
    prop.object.visible = true;
    stands = { find, prop };
  };

  return {
    /** The slot finds take. */
    get slot() { return slot(); },
    /** The slot for what comes by parcel; held: as show() has it. */
    giftSlot: (held) => layout({ held, gift: true, first: true }).gift,
    /**
     * @param {{ items: (n: number) => object[], find: object|null, held: boolean, gift?: object|null, coming?: boolean, first?: boolean }} what
     *   items: the memory pack's things without the gift, newest first, at most n; find: the pack's entry for what stands in
     *   the finds' slot; held: that slot is not a card's, as something stands in it or is on its way to it;
     *   gift: the thing that came by parcel today; coming: it is on its way to its slot; first: it is the later of the two
     */
    show({ items, find: brought, held, gift = null, coming = false, first = false }) {
      const at = layout({ held, gift, first }), find = at.find < 0 ? null : brought;
      // the pack's entry itself, not its id: ids are one of a kind only within a place
      if (find !== (stands?.find ?? null)) {
        takeAway();
        if (find) stand(find);
        key = null;
      }
      const others = Array.from({ length: shelf.count }, (_, i) => i).filter((i) => i !== at.find && i !== at.gift);
      const list = items(others.length);
      cards = Array.from({ length: shelf.count }, (_, i) => (i === at.gift ? (coming ? null : gift) : list[others.indexOf(i)] ?? null));
      const next = JSON.stringify([cards.map((k) => k?.id ?? null), at, stands?.find.id ?? null]);
      if (next === key) return null;
      key = next;
      const set = shelf.set(cards.map((k) => k && { photo: k.photo ? urlOf(k.photo) : null, icon: k.icon ?? null, picture: given?.item === k ? given.picture : null }));
      given = null;
      if (stands) shelf.stand(slot(), stands.prop.object, stands.prop.rest);
      return set;
    },
    /** Takes over a find that director.bring() has just put down, so that the next show() leaves it where it is. */
    adopt(find, prop) {
      takeAway();
      stands = { find, prop };
      key = null;
    },
    /** The picture of a thing, loaded already: for the next show(). */
    receive(item, picture) { given = { item, picture }; },
    /** What is in slot i: { find }, { item } or null. */
    at(i) {
      if (stands && i === slot()) return { find: stands.find };
      return cards[i] ? { item: cards[i] } : null;
    },
    /** The memory pack's things that are on the shelf. */
    items: () => cards.filter(Boolean),
    /** For checks: { slot, find, cards } by id. */
    state: () => ({ slot: spot, find: stands?.find.id ?? null, cards: cards.map((k) => k?.id ?? null) }),
  };
}
