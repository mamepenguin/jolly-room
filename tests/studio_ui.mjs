// The rooms drawn with baked light, in the page: every way at every place, every walk, no errors.
//   node tests/studio_ui.mjs URL [INSTANCE ...]      URL = the page with no query
import { chromium } from './browser.mjs';
import { waysInPage } from './ways_in_page.mjs';

const [url, ...names] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const results = [], errors = [];
const check = (name, ok, detail) => { results.push(Boolean(ok)); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 1200)); };
await Promise.all((names.length ? names : ['jolly', 'cat', 'bear']).map((inst) => waysInPage(browser, url, inst, check, errors, { depth: true, at: '15:00' })));
check(`no errors in the console (${errors.length})`, !errors.length, errors.slice(0, 5));
await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(failed ? `FAIL ${failed}` : 'PASS', `${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
