// Dashboard weather card helpers (2026-11-30 refinements): the +6h /
// +12h forecast pills and the anchor-timezone clock.
//
// Pure functions only - no DOM, no fetch, no storage. The dashboard's
// loadWeather() (src/app.js) feeds these the hourly series from the
// same Open-Meteo forecast response the weather card already loads,
// plus the active geographic profile's timezone. Nothing here names a
// county, a place, or a timezone: the zone always arrives as an
// argument resolved from the active profile, so a future profile in
// another zone works unchanged.
//
// Open-Meteo hourly times are wall-clock strings in the requested
// timezone ("2026-11-30T14:00", no offset). All arithmetic below is
// done in that wall-clock frame: the current instant is converted to
// the profile zone's wall clock via Intl, and hourly entries are
// parsed in the same frame, so "now + 6 hours" means six wall-clock
// hours later in the profile's own timezone.

// WMO weather codes that mean precipitation or a thunderstorm - the
// forecast's own condition signal for inclement weather.
const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const STORM_CODES = new Set([95, 96, 99]);

// Sustained wind at or above this speed (mph, the unit the weather
// card requests) counts as inclement on its own.
export const INCLEMENT_WIND_MPH = 25;

// The inclement-weather kind for one forecast hour, or null when the
// hour is fair. A condition code takes precedence over wind, so a
// rainy hour with strong wind still reports 'rain'.
export function inclementKind(weatherCode, windMph) {
  if (STORM_CODES.has(weatherCode)) return 'storm';
  if (SNOW_CODES.has(weatherCode)) return 'snow';
  if (RAIN_CODES.has(weatherCode)) return 'rain';
  if (Number.isFinite(windMph) && windMph >= INCLEMENT_WIND_MPH) return 'wind';
  return null;
}

// The wall-clock parts of an instant in an IANA timezone.
export function zonedParts(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
  }).formatToParts(new Date(ms));
  const out = {};
  for (const p of parts) if (p.type !== 'literal') out[p.type] = Number(p.value);
  return out; // { year, month, day, hour, minute }
}

// Treat wall-clock parts as a UTC timestamp - a comparable frame for
// arithmetic and for matching Open-Meteo's local time strings.
// (Exported for src/weather-outlook.js, which works in the same frame.)
export function wallClockMs({ year, month, day, hour = 0, minute = 0 }) {
  return Date.UTC(year, month - 1, day, hour, minute);
}

// Parse an Open-Meteo local time string ("2026-11-30T14:00") into the
// same wall-clock frame. (Exported for src/weather-outlook.js.)
export function localTimeMs(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '');
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}

// "3 PM" for a wall-clock-frame timestamp.
export function hourLabel(wallMs) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: 'UTC' }).format(new Date(wallMs));
}

// Select the forecast entries for now + offsetHours in the profile
// timezone. Returns one entry per offset that exists in the hourly
// series (an offset beyond the loaded forecast is simply absent).
// hourly: { time: [...], temperature_2m: [...], weather_code: [...],
// wind_speed_10m: [...] } - the code/wind arrays may be missing, in
// which case those fields are null and no symbol is derived.
export function selectForecastPills(hourly, nowMs, timeZone, offsets = [6, 12]) {
  const times = hourly?.time || [];
  if (!times.length) return [];
  const byWallHour = new Map();
  times.forEach((t, i) => {
    const ms = localTimeMs(t);
    if (Number.isFinite(ms)) byWallHour.set(Math.floor(ms / 3600000), i);
  });
  const nowWall = wallClockMs(zonedParts(nowMs, timeZone));
  const out = [];
  for (const offsetHours of offsets) {
    const target = nowWall + offsetHours * 3600000;
    const idx = byWallHour.get(Math.floor(target / 3600000));
    if (idx === undefined) continue;
    const code = hourly.weather_code?.[idx] ?? null;
    const wind = hourly.wind_speed_10m?.[idx] ?? null;
    out.push({
      offsetHours,
      timeIso: times[idx],
      hourLabel: hourLabel(target),
      tempF: hourly.temperature_2m?.[idx] ?? null,
      weatherCode: code,
      windMph: wind,
      kind: inclementKind(code, wind)
    });
  }
  return out;
}

// The current time in an IANA timezone, e.g. "8:00 AM CST" - the
// anchor clock's display. The zone abbreviation comes from Intl for
// the given zone, never from a table here.
export function formatAnchorTime(ms, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
  }).format(new Date(ms));
}
