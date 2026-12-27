// A parcel brought in and opened, as one errand of the director's: held under one arm through the door,
// in both on the way, set down, opened when asked or after a while, what was in it shown, the box
// folded away and the thing set on the shelf. director.deliver() starts it.

// s: the bubble is read, then an eye on the parcel and one on whoever is looking, by turns
const GLANCE = [2.2, 3.4];
const GONE = 0.6;   // s it takes to fold away unopened

/**
 * @param stage  the director's own means: { clips, anim, props, now(), say(text), lookAt(point, s), viewer, bubble: s,
 *   walk(mine, goal, then), over(clip, then): a gesture, hold(clip, reaches, then): takes up a kept clip whose hand is bent
 *   toward { pick, put } }
 * @param how    as director.deliver() has it
 * @param enters whether it is outside the door and comes in through it
 * @returns the errand: { step(), open(), cut(), ... }; its stage is "done" when nothing is left to do
 */
export function makeUnwrap({ clips, anim, props, now, say, lookAt, viewer, bubble, walk, over, hold }, { from, box, card, lines, wait, opens, then }, enters) {
  let since = now(), next = 0, glance = 0, asked = false, begun = null, opening = false;
  // runs `act` once on coming to a stage
  const once = (act) => { if (begun === mine.stage) return; begun = mine.stage; since = now(); act(); };
  const to = (stage) => { mine.stage = stage; };
  const kept = { ...box.prop.rest };
  const onShelf = () => { card.prop.rest = { ...card.to.rest }; card.prop.clear = card.to.clear; };

  const mine = {
    bring: true, name: 'bring', stage: enters ? 'in' : 'carry', carry: true, single: box.slot, slot: box.slot, to: box.to, place: box.to.place, from, then,
    /** Opens it now, or as soon as it stands there. */
    open() { asked = true; },
    get waiting() { return mine.stage === 'wait'; },
    /** From the first move of opening it on, which is when `opens` is told. */
    get opened() { return opening; },
    /** Has it folded away unopened, and what was in it with it. */
    leave() { to('leave'); },
    /** Broken off: the box is gone, and what was in it is where it was going, or gone too when it was not opened. */
    cut() {
      if (mine.slot === box.slot) props.setDown(box.slot);
      box.prop.remove();
      if (!opening) { card.prop.remove(); mine.to = null; return; }
      onShelf();
      if (mine.slot !== card.slot) props.give(card.slot, card.prop);
      props.setDown(card.slot);
      card.prop.parts.turn(1);
      card.prop.object.visible = true;
      mine.to = null;
    },
    step() {
      const t = now();
      if (mine.stage === 'in') once(() => walk(mine, from, () => to('both')));
      else if (mine.stage === 'both') {
        once(() => anim.unstow());
        if (!anim.stowing) to('carry');
      } else if (mine.stage === 'carry') once(() => walk(mine, box.to, () => to('down')));
      else if (mine.stage === 'down') once(() => anim.release());
      else if (mine.stage === 'wait') {
        once(() => { say(lines.guess); lookAt(viewer.position, bubble); next = t + bubble; });
        if (asked || t - since >= wait) { to('open'); return; }
        if (t >= next) {
          const down = glance++ % 2 === 0;
          lookAt(down ? kept.position : viewer.position, GLANCE[down ? 0 : 1]);
          next = t + GLANCE[down ? 0 : 1];
        }
      } else if (mine.stage === 'leave') {
        once(() => {});
        box.prop.fold(Math.min(1, (t - since) / GONE));
        if (t - since >= GONE) { box.prop.remove(); card.prop.remove(); to('done'); }
      } else if (mine.stage === 'open') {
        once(() => { opening = true; opens?.(); card.prop.object.visible = true; card.prop.object.position.copy(card.prop.rest.position); card.prop.object.quaternion.copy(card.prop.rest.quaternion); over(box.open, () => to('take')); });
        box.prop.open(Math.min(1, (t - since) / (0.86 * clips[box.open].length)));
      } else if (mine.stage === 'take') {
        once(() => {
          box.prop.open(1);
          props.give(card.slot, card.prop);
          mine.slot = card.slot; mine.to = card.to; mine.single = null;
          hold(card.clip, { pick: card.reach, put: card.to.reach }, () => to('done'));
        });
        if (anim.phase === 'keep') { onShelf(); to('show'); }
      } else if (mine.stage === 'show') {
        once(() => { lookAt(viewer.position, clips[card.show].length); say(lines.open); over(card.show); next = t + Math.max(bubble, clips[card.show].length); });
        if (t >= next && !anim.gesturing) to('pack');
      } else if (mine.stage === 'pack') {
        once(() => over(box.pack, () => { box.prop.remove(); to('shelf'); }));
        if (mine.stage === 'pack') box.prop.fold(Math.min(1, (t - since) / clips[box.pack].length));
      } else if (mine.stage === 'shelf') once(() => walk(mine, card.to, () => to('put')));
      else if (mine.stage === 'put') once(() => anim.release());
    },
    /** The box has been put down: the clip that did it is over. */
    down() { props.setDown(box.slot); mine.slot = null; mine.to = null; to('wait'); },
  };
  return mine;
}
