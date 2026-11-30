/* Phase 2 §6 (owner-approved, 2026-11-30): the weather outlook.
 *
 * The +6h/+12h forecast pills in the Home weather card are replaced
 * by ONE concise natural-language outlook - a short status phrase
 * plus one explanatory sentence, with a simple symbol where
 * appropriate - computed by the pure module src/weather-outlook.js
 * from the hourly series of the SAME forecast response the card
 * already loads. These tests pin: a meaningful change is identified
 * (precipitation arriving, clearing, continuing; a real temperature
 * swing; wind rising), a stable day is identified as stable,
 * insignificant fluctuations are not dressed up as news, an
 * insufficient forecast yields no invented conclusion, no pill
 * machinery remains in the markup/app/stylesheet, and the weather
 * request itself is unchanged (same fields, same two forecast days -
 * nothing added, and nothing removed that the outlook or any other
 * current feature reads).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildWeatherOutlook, OUTLOOK_TEMP_SWING_F } from '../src/weather-outlook.js';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');

const CHICAGO = 'America/Chicago';
// 14:00 UTC is 8:00 AM in Chicago (CST): the outlook window is the
// wall-clock span 8 AM -> 8 PM on 2026-11-30.
const NOW = Date.parse('2026-11-30T14:00:00Z');

function hourlyFixture() {
  const time = [], temperature_2m = [], weather_code = [], wind_speed_10m = [];
  for (const day of ['2026-11-30', '2026-12-01']) {
    for (let h = 0; h < 24; h++) {
      time.push(`${day}T${String(h).padStart(2, '0')}:00`);
      temperature_2m.push(34);
      weather_code.push(2);
      wind_speed_10m.push(6);
    }
  }
  const hourly = { time, temperature_2m, weather_code, wind_speed_10m };
  const set = (iso, fields) => { const i = time.indexOf(iso); assert.ok(i >= 0, iso); for (const [k, v] of Object.entries(fields)) hourly[k][i] = v; };
  const setRange = (fromIso, toIso, fields) => {
    const a = time.indexOf(fromIso), b = time.indexOf(toIso);
    assert.ok(a >= 0 && b >= a, `${fromIso}..${toIso}`);
    for (let i = a; i <= b; i++) for (const [k, v] of Object.entries(fields)) hourly[k][i] = v;
  };
  return { hourly, set, setRange };
}

test('outlook: precipitation arriving later is the headline change', () => {
  const { hourly, setRange } = hourlyFixture();
  setRange('2026-11-30T14:00', '2026-11-30T23:00', { weather_code: 61 });
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Rain moving in');
  assert.equal(o.kind, 'rain');
  assert.ok(o.sentence.includes('expected by 2 PM'), o.sentence);
});

test('outlook: precipitation that ends is reported as clearing', () => {
  const { hourly, setRange } = hourlyFixture();
  setRange('2026-11-30T08:00', '2026-11-30T11:00', { weather_code: 71 });
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Snow clearing');
  assert.equal(o.kind, 'snow');
  assert.ok(o.sentence.includes('ease by 12 PM'), o.sentence);
});

test('outlook: precipitation throughout is reported as continuing', () => {
  const { hourly, setRange } = hourlyFixture();
  setRange('2026-11-30T08:00', '2026-11-30T20:00', { weather_code: 95 });
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Thunderstorms at times');
  assert.equal(o.kind, 'storm');
});

test('outlook: a meaningful dry temperature swing is identified', () => {
  const { hourly, set } = hourlyFixture();
  set('2026-11-30T20:00', { temperature_2m: 34 + OUTLOOK_TEMP_SWING_F + 3 });
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Warming up');
  assert.equal(o.kind, null);
  assert.ok(o.sentence.includes('no precipitation expected'), o.sentence);
});

test('outlook: wind rising to the inclement threshold is identified', () => {
  const { hourly, setRange } = hourlyFixture();
  setRange('2026-11-30T17:00', '2026-11-30T20:00', { wind_speed_10m: 31 });
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Winds picking up');
  assert.equal(o.kind, 'wind');
  assert.ok(o.sentence.includes('31 mph'), o.sentence);
});

test('outlook: a stable day is identified as mostly stable', () => {
  const { hourly } = hourlyFixture();
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Mostly stable');
  assert.equal(o.kind, null);
  assert.ok(o.sentence.includes('much the same'), o.sentence);
});

test('outlook: insignificant fluctuations are not noisy', () => {
  const { hourly, set, setRange } = hourlyFixture();
  // A 4-degree drift (below the meaningful swing) and a breezy but
  // sub-threshold afternoon change nothing: still mostly stable.
  set('2026-11-30T20:00', { temperature_2m: 38 });
  setRange('2026-11-30T14:00', '2026-11-30T18:00', { wind_speed_10m: 20 });
  const o = buildWeatherOutlook(hourly, NOW, CHICAGO);
  assert.equal(o.status, 'Mostly stable');
});

test('outlook: an insufficient forecast yields no invented conclusion', () => {
  assert.equal(buildWeatherOutlook(null, NOW, CHICAGO), null);
  assert.equal(buildWeatherOutlook({ time: [] }, NOW, CHICAGO), null);
  assert.equal(buildWeatherOutlook(undefined, NOW, CHICAGO), null);
  const { hourly } = hourlyFixture();
  // Only two loaded hours in the window: not enough to sum up a day.
  const sparse = { time: hourly.time.slice(8, 10), temperature_2m: hourly.temperature_2m.slice(8, 10), weather_code: hourly.weather_code.slice(8, 10), wind_speed_10m: hourly.wind_speed_10m.slice(8, 10) };
  assert.equal(buildWeatherOutlook(sparse, NOW, CHICAGO), null);
  // Temperatures missing at the window edges: no conclusion either.
  const noTemps = { time: hourly.time, weather_code: hourly.weather_code, wind_speed_10m: hourly.wind_speed_10m };
  assert.equal(buildWeatherOutlook(noTemps, NOW, CHICAGO), null);
  // The app renders the cautious fallback for exactly this case.
  assert.ok(app.includes('The forecast does not say enough yet to sum up the day.'), 'cautious fallback copy present in the app');
});

test('outlook: no pills remain - not in the markup, the app, or the stylesheet', () => {
  assert.ok(!html.includes('wx-pills'), 'no pills container in the markup');
  assert.ok(!html.includes('weather-pill'), 'no pill element in the markup');
  assert.ok(!app.includes('renderForecastPills'), 'no pill renderer in the app');
  assert.ok(!app.includes('wx-pills'), 'the app never touches a pills container');
  assert.ok(!css.includes('.weather-pill'), 'no pill styling remains');
  assert.ok(html.includes('id="wx-outlook"'), 'the outlook container is in the weather card');
  assert.ok(app.includes('renderWeatherOutlook(w.hourly, ctx.timezone)'), 'the outlook renders from the loaded response');
});

test('outlook: the weather request is unchanged - no new requests, no fields removed', () => {
  // The exact request the card has made since the refinements round:
  // the outlook reads hourly temperature/code/wind from it, Discover
  // keeps its own separate weather path in find-a-species.js, and
  // forecast_days stays 2 because the 12-hour window crosses midnight
  // in the evening. Nothing was added and nothing was removed.
  assert.ok(app.includes("current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m'"), 'current fields unchanged');
  assert.ok(app.includes("hourly: 'temperature_2m,weather_code,wind_speed_10m'"), 'hourly fields unchanged');
  assert.ok(app.includes("daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max'"), 'daily fields unchanged');
  assert.ok(app.includes("forecast_days: '2'"), 'forecast span unchanged');
  assert.equal((app.match(/api\.open-meteo\.com/g) || []).length, 1, 'exactly one weather request site in the app - the outlook adds none');
});
