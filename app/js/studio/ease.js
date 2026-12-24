// Every other frame while nobody touches the room. Drawn at full speed for minutes a phone gets hot and then takes
// three times as long for the same picture, just when someone comes to look around.
const AFTER = 4, EVERY = 1 / 30, SLACK = 0.004;
// left alone for longer it is a picture on the wall, and the battery matters more
const LONG = 60, SELDOM = 1 / 20;
// frames this many times longer while at rest are no longer the pause between them: the pace has to look
const LATE = 1.15, LOOK = 5;

/** @returns {{resting: boolean, touch(): void, skip(now: number, busy: boolean): boolean}}  skip: whether to leave out the frame at `now` (s); busy: something moves the camera or is being measured */
export function makeEase() {
  let touched = 0, drawn = -1, late = 0, now = 0;
  const ease = {
    resting: false,
    touch() { touched = now; },
    skip(at, busy) {
      now = at;
      if (busy) touched = Math.max(touched, at - AFTER + 1);
      ease.resting = at - touched > AFTER;
      if (!ease.resting) { late = 0; drawn = at; return false; }
      const since = at - drawn, every = at - touched > LONG ? SELDOM : EVERY;
      if (since < every - SLACK) return true;
      late = since > every * LATE ? late + 1 : Math.max(0, late - 1);
      if (late > 20) { late = 0; touched = at - AFTER + LOOK; }
      drawn = at;
      return false;
    },
  };
  return ease;
}
