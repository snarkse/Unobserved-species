/* Weather outlook for the dashboard weather card (Phase 2, 2026-11-30).
 *
 * ONE concise natural-language outlook for the rest of the day - a
 * short status phrase plus one explanatory sentence, with a simple
 * weather symbol where appropriate - replacing the +6h/+12h forecast
 * pills. It reads ONLY the hourly series of the forecast response the
 * weather card already loads (temperature, weather code, wind): no
 * additional requests, no new fields. Pure functions - no DOM, no
 * fetch, no storage - in the same wall-clock frame as
 * src/weather-pills.js (Open-Meteo hourly times are wall-clock strings
 * in the profile's timezone).
 *
 * What counts as a meaningful change, in priority order:
 *   1. precipitation starting (dry now, rain/snow/storm arriving),
 *   2. precipitation ending (wet now, a dry rest of the day ahead),
 *   3. precipitation continuing through the window,
 *   4. a temperature swing of about 6°F or more across the window,
 *   5. wind rising to the inclement threshold (25 mph) later.
 * Anything smaller is reported as mostly stable - insignificant
 * fluctuations are not dressed up as news. When the loaded series
 * cannot support a conclusion (too few hours, no temperatures), the
 * outlook is null and the card says so cautiously instead of
 * inventing one. Language is plain, temperatures are rounded, and
 * nothing here is a detectability or field recommendation - it is a
 * general forecast summary only.
 */
import { inclementKind, zonedParts, wallClockMs, localTimeMs, hourLabel, INCLEMENT_WIND_MPH } from './weather-pills.js';

// How far ahead the outlook reads: the rest of the day, about 12
// hours - the span the retired pills sampled at its far end.
export const OUTLOOK_WINDOW_HOURS = 12;
// A temperature change across the window smaller than this (in °F,
// the unit the card requests) is not a meaningful change.
export const OUTLOOK_TEMP_SWING_F = 6;
// Fewer usable hours than this cannot support a reliable summary.
const MIN_WINDOW_HOURS = 4;

const PRECIP_LABELS = { rain: 'Rain', snow: 'Snow', storm: 'Thunderstorms' };

// The precipitation kind for one hour from its condition code alone
// (wind never makes an hour "precipitation").
function precipKind(code) {
  const kind = inclementKind(code, null);
  return kind === 'rain' || kind === 'snow' || kind === 'storm' ? kind : null;
}

// Build the outlook from an Open-Meteo hourly series. Returns
// { status, sentence, kind } - kind is the symbol key ('rain', 'snow',
// 'storm', 'wind', or null for a calm/stable outlook) - or null when
// the series cannot support a reliable conclusion.
export function buildWeatherOutlook(hourly, nowMs, timeZone) {
  const times = hourly?.time || [];
  if (!times.length || !Number.isFinite(nowMs) || !timeZone) return null;
  const entries = [];
  times.forEach((t, i) => {
    const ms = localTimeMs(t);
    if (!Number.isFinite(ms)) return;
    entries.push({
      ms,
      tempF: hourly.temperature_2m?.[i] ?? null,
      code: hourly.weather_code?.[i] ?? null,
      windMph: hourly.wind_speed_10m?.[i] ?? null
    });
  });
  entries.sort((a, b) => a.ms - b.ms);
  const nowWall = wallClockMs(zonedParts(nowMs, timeZone));
  const windowStart = Math.floor(nowWall / 3600000) * 3600000;
  const win = entries.filter(e => e.ms >= windowStart && e.ms <= nowWall + OUTLOOK_WINDOW_HOURS * 3600000);
  if (win.length < MIN_WINDOW_HOURS) return null;
  const first = win[0];
  const last = win[win.length - 1];
  if (first.tempF == null || last.tempF == null) return null;

  const kinds = win.map(e => precipKind(e.code));
  const firstWet = kinds.findIndex(k => k != null);
  const tempDelta = last.tempF - first.tempF;
  const trend = Math.abs(tempDelta) >= OUTLOOK_TEMP_SWING_F
    ? ` Temperatures ${tempDelta > 0 ? 'climb' : 'fall'} from about ${Math.round(first.tempF)}° to about ${Math.round(last.tempF)}°.`
    : '';

  // 1. Precipitation starting later.
  if (firstWet > 0) {
    const kind = kinds[firstWet];
    return {
      status: `${PRECIP_LABELS[kind]} moving in`,
      sentence: `Dry for now, with ${PRECIP_LABELS[kind].toLowerCase()} expected by ${hourLabel(win[firstWet].ms)}.${trend}`,
      kind
    };
  }
  // 2/3. Precipitation at the start of the window.
  if (firstWet === 0) {
    const kind = kinds[0];
    const lastWet = kinds.reduce((acc, k, i) => (k != null ? i : acc), -1);
    if (lastWet < win.length - 1) {
      return {
        status: `${PRECIP_LABELS[kind]} clearing`,
        sentence: `${PRECIP_LABELS[kind]} should ease by ${hourLabel(win[lastWet + 1].ms)}, turning drier later.${trend}`,
        kind
      };
    }
    return {
      status: `${PRECIP_LABELS[kind]} at times`,
      sentence: `${PRECIP_LABELS[kind]} is expected on and off through the rest of the day.${trend}`,
      kind
    };
  }
  // 4. A meaningful temperature swing, dry throughout.
  if (Math.abs(tempDelta) >= OUTLOOK_TEMP_SWING_F) {
    return {
      status: tempDelta > 0 ? 'Warming up' : 'Cooling down',
      sentence: `Temperatures ${tempDelta > 0 ? 'climb' : 'fall'} from about ${Math.round(first.tempF)}° at ${hourLabel(first.ms)} to about ${Math.round(last.tempF)}° by ${hourLabel(last.ms)}, with no precipitation expected.`,
      kind: null
    };
  }
  // 5. Wind rising to the inclement threshold later.
  const windyAt = win.findIndex(e => Number.isFinite(e.windMph) && e.windMph >= INCLEMENT_WIND_MPH);
  if (windyAt > 0) {
    return {
      status: 'Winds picking up',
      sentence: `Winds strengthen later, reaching about ${Math.round(win[windyAt].windMph)} mph by ${hourLabel(win[windyAt].ms)}.`,
      kind: 'wind'
    };
  }
  // Nothing meaningful: mostly stable.
  return {
    status: 'Mostly stable',
    sentence: 'No big changes expected - conditions stay much the same through the rest of the day.',
    kind: null
  };
}
