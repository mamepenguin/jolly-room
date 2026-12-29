// The people of a memory pack, "people": [{ id, call, since?, anniversary? }], and the {id} that any pack writes for them; the "words" of a
// behaviour pack, { name: text }, for which a room pack may have others of its own, and the {name} written for those.
// The page and the pack checks share this.

const ID = /^[a-z][a-z0-9]*$/;
// filled in by others: {time} and {date} as a line is said, {place} with the roles
const ELSEWHERE = ['time', 'date', 'place'];
// filled in by memory.js, in the lines of an "anniversary" alone
const TAKEN = [...ELSEWHERE, 'years', 'days'];
const ANNIVERSARY = /^(people|memories)\[\d+\]\.anniversary\[\d+\](\.text)?$/;
// filled in by parcel.js, with the one a parcel is from
const SENDER = /^parcels\.guess\[\d+\](\.text)?$/;
// {2} and {1,3} in the patterns a room finds its furniture by
const COUNT = /^\d+(,\d*)?$/;
const KINDS = ['instance', 'room', 'behavior', 'memory'];

/** True for a "YYYY-MM-DD" the calendar has. */
function isDay(s) {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '') ?? [];
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === Number(d);
}

/** Throws on an "anniversary" that is not a list of "text" or { days, text }. */
export function checkAnniversary(list, at) {
  if (list === undefined) return;
  if (!Array.isArray(list)) throw new Error(`${at}.anniversary is a list of lines`);
  list.forEach((l, i) => {
    if (typeof l === 'string' && l) return;
    if (typeof l?.text !== 'string' || !l.text || !Number.isInteger(l.days) || l.days < 1) throw new Error(`${at}.anniversary[${i}] is "text" or { days, text }, days a whole number of 1 or more`);
  });
}

/** Throws on "people" the names could not be filled in from. */
export function checkPeople(pack) {
  const where = `memory pack ${pack.id}`, people = pack.people ?? [];
  if (!Array.isArray(people)) throw new Error(`${where}: people is a list of { id, call }`);
  const seen = new Set();
  people.forEach((p, i) => {
    const at = `${where}: people[${i}]`;
    if (typeof p?.id !== 'string' || !ID.test(p.id) || TAKEN.includes(p.id)) throw new Error(`${at}.id "${p?.id}" is small letters and digits, a letter first, and none of ${TAKEN.join(', ')}`);
    if (seen.has(p.id)) throw new Error(`${at}: id "${p.id}" twice`);
    seen.add(p.id);
    if (typeof p.call !== 'string' || !p.call || /[{}]/.test(p.call)) throw new Error(`${at}.call is a text without { }`);
    checkAnniversary(p.anniversary, at);
    if ((p.since !== undefined || p.anniversary?.length) && !isDay(p.since)) throw new Error(`${at}.since is "YYYY-MM-DD", the day its anniversaries are counted from`);
  });
}

/**
 * Fills {id}, and the names of "words", in every string of the packs, whatever its key; keys stay as they are.
 * @param {{ instance: object, room: object, behavior: object, memory?: object }} packs  laid out
 * @returns {{ packs: object, unknown: string[], unspoken: string[] }}  the packs with the names filled in;
 *   the braces that name nobody, {years} and {days} outside their place; {time} and {date} written where nothing is said
 */
export function fillPeople(packs) {
  const calls = new Map((Array.isArray(packs.memory?.people) ? packs.memory.people : []).map((p) => [p?.id, p?.call]));
  const words = new Map(Object.entries({ ...packs.behavior?.words, ...packs.room?.words }));
  const unknown = [], unspoken = [];
  const fill = (v, where, at, said, kind) => {
    if (typeof v === 'string') {
      const text = `${where}: ${at} "${v}"`;
      if (!said && /\{(time|date)\}/.test(v)) unspoken.push(`${text}: {time} and {date} are filled in only in what the character says`);
      const anniversary = kind === 'memory' && ANNIVERSARY.exec(at);
      return v.replace(/\{([^{}]*)\}/g, (written, name) => {
        if (name === 'from' && kind === 'behavior' && SENDER.test(at)) return written;
        if (calls.has(name)) return calls.get(name);
        if (words.has(name)) return words.get(name);
        if (name === 'years' || name === 'days') {
          // a line of so many days has no number of years to say
          if (!anniversary || (name === 'years' && anniversary[2])) unknown.push(`${text}: ${written} is filled in only in an "anniversary"${name === 'years' ? ', in a line that is a text alone' : ''}`);
          return written;
        }
        if (!ELSEWHERE.includes(name) && !COUNT.test(name)) unknown.push(`${text}: nobody of "people" is ${written}, nor is it one of "words"`);
        return written;
      });
    }
    if (Array.isArray(v)) return v.map((x, i) => fill(x, where, `${at}[${i}]`, said, kind));
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, where, at ? `${at}.${k}` : k, said || k === 'lines' || k === 'anniversary', kind)]));
  };
  const filled = KINDS.filter((kind) => packs[kind]).map((kind) => [kind, fill(packs[kind], kind === 'instance' ? kind : `${kind === 'behavior' ? 'behaviour' : kind} pack ${packs[kind].id}`, '', false, kind)]);
  return { packs: { ...packs, ...Object.fromEntries(filled) }, unknown, unspoken };
}
