// Real weather from Open-Meteo (https://api.open-meteo.com).
// Returns the same { season, day, at } interface as makeWeather in weather.js.
// Returns null on fetch failure; the caller uses makeWeather(climate) as fallback.
//
// instance "realWeather":
//   lat: number  latitude (municipality-level; no exact address)
//   lon: number  longitude
//
// The forecast for today and tomorrow is fetched at startup unless one of this day for this place, younger than FRESH_MS, is in localStorage.
// A missing lat/lon skips the fetch silently; the caller shows no fallback label.
import { makeWeather, KINDS, kindOf } from './weather.js';

const CACHE_KEY = 'museRealWeather';
const TIMEOUT_MS = 3000;
const FRESH_MS = 3 * 3600e3;

// WMO weather interpretation code (https://open-meteo.com/en/docs) → dominant kind
function wmoKind(code) {
  if (code <= 1) return 'sunny';
  if (code <= 3 || code === 45 || code === 48) return 'cloudy';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  return 'rain'; // drizzle 51-67, rain showers 80-82, thunderstorm 95-99, freezing variants
}

// { sunny, cloudy, rain, snow } shares summing to 1 for a single WMO code
function wmoShares(code) {
  const k = wmoKind(code);
  return Object.fromEntries(KINDS.map((x) => [x, x === k ? 1 : 0]));
}

// YYYY-MM-DD in the given IANA timezone
function todayStr(timeZone) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** The forecast fetched earlier today for this place: { at: ms, hourly }, or null. */
function loadCache(place, timeZone) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    return c?.place === place && c.fetchedDate === todayStr(timeZone) && c.hourly ? c : null;
  } catch { return null; }
}

function saveCache(place, timeZone, hourly) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ place, at: Date.now(), fetchedDate: todayStr(timeZone), hourly }));
  } catch { /* localStorage not available */ }
}

// Returns { 'YYYY-MM-DD': number[24] } for today and tomorrow, or throws on failure
async function fetchForecast(lat, lon, timeZone) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
    + `&hourly=weathercode&timezone=${encodeURIComponent(timeZone)}&forecast_days=2`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(json.reason ?? 'Open-Meteo error');
    const { time, weathercode } = json.hourly ?? {};
    if (!Array.isArray(time) || !Array.isArray(weathercode) || time.length !== weathercode.length) {
      throw new Error('Open-Meteo: unexpected response shape');
    }
    const hourly = {};
    for (let i = 0; i < time.length; i++) {
      const date = time[i].slice(0, 10); // 'YYYY-MM-DD'
      if (!hourly[date]) hourly[date] = [];
      hourly[date].push(weathercode[i]);
    }
    return hourly;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns the same { season(date), day(date), at(date, minute) } as makeWeather,
 * backed by Open-Meteo hourly forecast. Season is still taken from climate.seasons.
 * Returns null if fetch fails (or lat/lon absent); the caller falls back to makeWeather.
 */
export async function makeRealWeather(I) {
  const { lat, lon } = I.realWeather ?? {};
  if (lat == null || lon == null) return null;

  const pseudo = makeWeather(I.climate);

  const place = `${lat},${lon},${I.timeZone}`, saved = loadCache(place, I.timeZone);
  let hourly = saved?.hourly;
  if (!saved || Math.abs(Date.now() - saved.at) > FRESH_MS) {
    try {
      hourly = await fetchForecast(lat, lon, I.timeZone);
      saveCache(place, I.timeZone, hourly);
    } catch (err) {
      console.warn('[real-weather] fetch failed:', err.message);
      if (!saved) return null;
    }
  }

  function at(date, minute) {
    const codes = hourly[date.key];
    const base = pseudo.at(date, minute); // season comes from climate.seasons
    if (!codes) return base;
    const hour = Math.min(23, Math.floor(minute / 60));
    const w = wmoShares(codes[hour]);
    return { ...w, kind: kindOf(w), season: base.season };
  }

  function day(date) {
    const codes = hourly[date.key];
    if (!codes) return pseudo.day(date);
    // Build turning points: emit a new entry whenever the kind changes
    const points = [[0, wmoKind(codes[0])]];
    for (let h = 1; h < codes.length; h++) {
      const k = wmoKind(codes[h]);
      if (k !== points[points.length - 1][1]) points.push([h * 60, k]);
    }
    points.push([1440, wmoKind(codes[Math.min(23, codes.length - 1)])]);
    return points;
  }

  return { season: pseudo.season, day, at };
}
