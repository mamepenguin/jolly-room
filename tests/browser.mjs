// The browser of the checks and of the camera. A page they open without a date or a weather gets a
// sunny 19 December: the day's plan and the light follow from both, and a check is to see the same each time.
// "weather=climate" asks for the weather of the instance's own climate.
// Import { chromium } from here instead of @playwright/test.
import { chromium as real } from '@playwright/test';

const DAY = '2026-12-19';

export function pinned(u) {
  if (typeof u !== 'string' || !/\.html/.test(u)) return u;
  const [path, hash = ''] = u.split('#');
  const add = [];
  if (!/[?&]date=/.test(path)) add.push(`date=${DAY}`);
  if (!/[?&]weather=/.test(path)) add.push('weather=sunny');
  if (!add.length) return u.replace(/&weather=climate\b/, '');
  return `${path.replace(/&weather=climate\b/, '')}${path.includes('?') ? '&' : '?'}${add.join('&')}${hash ? `#${hash}` : ''}`;
}

function wrapPage(p) {
  const goto = p.goto.bind(p);
  p.goto = (u, ...rest) => goto(pinned(u), ...rest);
  return p;
}

export const chromium = {
  async launch(options = {}) {
    const args = options.args?.filter((x) => process.platform === 'darwin' || x !== '--use-angle=metal');
    const b = await real.launch({ ...options, args });
    const newPage = b.newPage.bind(b);
    b.newPage = async (...a) => wrapPage(await newPage(...a));
    return b;
  },
};
