// A screen of 120 Hz asks for twice the frames of one of 60, and the graphics chip works twice as hard for a room that moves slowly.
const EVERY = 1000 / 60;
// a refresh this close to its time counts as on time: Safari tells when it came to the frame, in whole milliseconds
const SLACK = 3;
// how much of a frame's lateness goes over to the next: all of it, and 90 Hz would come down to 45; none, and a screen a little off 60 would lose a frame now and then
const PULL = 0.1;

/** @returns {{skip(now: number): boolean}}  skip: whether to leave out the refresh at `now` (ms, as requestAnimationFrame tells it) */
export function makeCap() {
  let due = -Infinity;
  return {
    skip(now) {
      const late = now - due;
      if (late < -SLACK) return true;
      due = (late < EVERY ? due + late * PULL : now) + EVERY;
      return false;
    },
  };
}
