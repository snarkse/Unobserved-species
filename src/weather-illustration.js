/* Twin Cities Unobserved Species Search — weather-condition
 * illustrations (Stage 2B.1)
 *
 * The consolidated weather + season dashboard card carries a small
 * condition illustration, selected from the weather data the card
 * already loads: the current WMO weather code of the SAME Open-Meteo
 * response the card renders (no new fields, no new requests - the
 * request contract is untouched). The artwork is a curated set of
 * locally bundled SVG files under assets/weather-illustrations/,
 * drawn for this stage in the site's visual language; nothing is
 * fetched remotely. Conditions that do not map cleanly - and any
 * state where weather is unavailable - resolve to the neutral
 * fallback illustration, never to a guessed condition.
 *
 * The code groups mirror weatherText() in src/app.js (the card's own
 * condition vocabulary), so the illustration can never disagree with
 * the condition text beside it.
 *
 * Pure: no DOM, no storage, no network.
 */

export const WEATHER_ILLUSTRATION_DIR = 'assets/weather-illustrations';

const KINDS = {
  clear: { label: 'Clear sky' },
  'partly-cloudy': { label: 'Partly cloudy' },
  overcast: { label: 'Overcast' },
  fog: { label: 'Fog' },
  drizzle: { label: 'Drizzle' },
  rain: { label: 'Rain' },
  snow: { label: 'Snow' },
  thunderstorm: { label: 'Thunderstorm' },
  neutral: { label: 'Weather conditions' }
};

// The illustration kind for a WMO weather code, or 'neutral' when
// the code is missing, not a number, or outside the mapped groups.
export function weatherIllustrationKind(code) {
  if (typeof code !== 'number' || !Number.isFinite(code)) return 'neutral';
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly-cloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'thunderstorm';
  return 'neutral';
}

// The illustration for a WMO weather code: { kind, file, label } -
// file is the local asset path the card's <img> points at; label is
// its accessible name.
export function weatherIllustration(code) {
  const kind = weatherIllustrationKind(code);
  return { kind, file: `${WEATHER_ILLUSTRATION_DIR}/${kind}.svg`, label: KINDS[kind].label };
}

// The neutral fallback, for unavailable weather: the card shows this
// rather than implying a condition it does not have.
export function neutralWeatherIllustration() {
  return weatherIllustration(null);
}
