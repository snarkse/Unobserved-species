/* Twin Cities Unobserved Species Search - seasonal theme presentation
 * (Stage 2A aesthetic integration, milestones M4/M5)
 *
 * PRESENTATION ONLY. This module owns the seasonal banner layer and
 * the Sunrise/Moonrise control. It is NOT a feature: it has no
 * registry entry, no entryPoint, no tab or pill, and the generic
 * shell neither knows nor needs to know it exists. It never reads or
 * alters observation data, species eligibility, recommendations, or
 * sync internals, and it imports nothing from src/data.js or
 * src/find-a-species.js.
 *
 * Inputs (all read-only, handed in by src/app.js):
 *   - the active geographic profile id (artwork selection follows the
 *     profile - never physical or account location),
 *   - the app's own season value (ecologicalSeason() in src/app.js is
 *     the sole six-season calendar; this module has no calendar),
 *   - the hero weather payload's sunrise/sunset for the active
 *     profile, handed over via setSunTimes() when loadWeather()
 *     completes (null when weather is unavailable or the profile has
 *     no weather context - the day artwork is then the fallback,
 *     mirroring the reference implementation's rule).
 *
 * Day/night state: the sun rule (Sunrise artwork from sunrise to
 * sunset, Moonrise otherwise), re-evaluated on a one-minute tick,
 * plus the manual override:
 *   - storage key tcus-bg-override, written ONLY in response to an
 *     explicit user choice on the control;
 *   - the record stores the chosen period together with the sun-rule
 *     period at choice time; the override wins while the sun rule
 *     still stands where it stood, and is cleared at the next actual
 *     sunrise/sunset boundary, when the sun rule resumes;
 *   - banner day/night is independent of the light/dark UI theme
 *     (that axis is pure CSS token variants in styles.css).
 *
 * Application: the resolved state is published as data-banner-season
 * / data-banner-period on <html> (styles.css resolves the --active-*
 * token pointers and banner layout from those attributes), the banner
 * <img> is pointed at the single resolved asset (on-demand loading:
 * only the currently selected asset is ever requested), and the
 * control is shown with manifest-sourced animal names in its
 * accessible labels. In a fallback state (unpopulated season or
 * unregistered collection) the attributes are removed, no image is
 * requested, and the control is hidden.
 *
 * On a blank installation this module is never instantiated (there is
 * no active profile to read), so it performs no storage writes and no
 * network activity there; theme initialization itself also writes
 * nothing - the only write in this module is the override record, on
 * an explicit user choice.
 */
import { collectionForProfile, resolveTheme } from './theme-manifest.js';

export const BG_OVERRIDE_KEY = 'tcus-bg-override';

// Pure: the sun-rule lighting period for an instant. Day runs from
// sunrise to sunset; unknown sun times fall back to day.
export function sunPeriod(nowMs, sunriseMs, sunsetMs) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(sunriseMs) || !Number.isFinite(sunsetMs)) return 'day';
  return nowMs >= sunriseMs && nowMs < sunsetMs ? 'day' : 'night';
}

// Pure: validate an override record read from storage. A record is
// { period, sunPeriod } - the user's chosen lighting period and the
// sun-rule period at the moment of choice. Anything else is no
// override.
export function parseOverride(raw) {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw);
    if (o && (o.period === 'day' || o.period === 'night') && (o.sunPeriod === 'day' || o.sunPeriod === 'night')) {
      return { period: o.period, sunPeriod: o.sunPeriod };
    }
  } catch { /* malformed records are no override */ }
  return null;
}

// Pure: the effective lighting period. The override wins while the
// sun-rule period still equals the period recorded at choice time;
// once the sun rule has moved on (a sunrise/sunset boundary passed)
// the override is stale and the sun rule resumes.
export function effectivePeriod(sun, override) {
  if (override && override.sunPeriod === sun) {
    return { period: override.period, overrideActive: override.period !== sun, overrideStale: false };
  }
  return { period: sun, overrideActive: false, overrideStale: Boolean(override) };
}

function defaultStorage() {
  try { return window.localStorage; } catch { return null; }
}

// Create the presentation controller. getSeasonName() must return the
// app's current ECO_SEASONS name; getProfileId() the active geographic
// profile id (or null). Both are read fresh on every evaluation, so a
// session-level profile switch re-resolves the artwork.
export function createSeasonalTheme({ getSeasonName, getProfileId, doc = document, storage = defaultStorage(), now = () => Date.now(), tickMs = 60000 } = {}) {
  const root = doc.documentElement;
  const img = doc.getElementById('banner-img');
  const control = doc.getElementById('bg-toggle');
  const dayBtn = control?.querySelector('[data-bg-period="day"]') || null;
  const nightBtn = control?.querySelector('[data-bg-period="night"]') || null;
  let sunTimes = null;
  let current = null;

  const readOverride = () => {
    try { return parseOverride(storage?.getItem(BG_OVERRIDE_KEY)); } catch { return null; }
  };
  const clearOverride = () => {
    try { storage?.removeItem(BG_OVERRIDE_KEY); } catch { /* storage unavailable */ }
  };

  function apply() {
    const collectionId = collectionForProfile(getProfileId?.());
    const seasonName = getSeasonName?.();
    const sun = sunPeriod(now(), sunTimes?.sunrise, sunTimes?.sunset);
    const eff = effectivePeriod(sun, readOverride());
    if (eff.overrideStale) clearOverride();
    const resolved = resolveTheme(collectionId, seasonName, eff.period);
    current = { ...resolved, sunPeriod: sun, overrideActive: eff.overrideActive };
    if (resolved.fallback) {
      delete root.dataset.bannerSeason;
      delete root.dataset.bannerPeriod;
      if (img) img.removeAttribute('src');
      if (control) control.hidden = true;
      return current;
    }
    root.dataset.bannerSeason = resolved.season;
    root.dataset.bannerPeriod = resolved.period;
    if (img && img.getAttribute('src') !== resolved.asset) img.setAttribute('src', resolved.asset);
    if (control && dayBtn && nightBtn) {
      const daySlot = resolveTheme(collectionId, seasonName, 'day');
      const nightSlot = resolveTheme(collectionId, seasonName, 'night');
      control.hidden = false;
      dayBtn.setAttribute('aria-label', `Sunrise background (${daySlot.animal})`);
      nightBtn.setAttribute('aria-label', `Moonrise background (${nightSlot.animal})`);
      dayBtn.setAttribute('aria-pressed', String(eff.period === 'day'));
      nightBtn.setAttribute('aria-pressed', String(eff.period === 'night'));
      dayBtn.classList.toggle('active', eff.period === 'day');
      nightBtn.classList.toggle('active', eff.period === 'night');
    }
    return current;
  }

  // The one storage write in the theme system: an explicit user
  // choice on the control, recorded with the sun-rule period at
  // choice time so it clears at the next sun boundary.
  function choose(period) {
    const sun = sunPeriod(now(), sunTimes?.sunrise, sunTimes?.sunset);
    try { storage?.setItem(BG_OVERRIDE_KEY, JSON.stringify({ period, sunPeriod: sun })); } catch { /* storage unavailable */ }
    apply();
  }

  dayBtn?.addEventListener('click', () => choose('day'));
  nightBtn?.addEventListener('click', () => choose('night'));

  // Handed the hero weather payload's sun times by src/app.js (ISO
  // strings in the profile's timezone), or null when weather is
  // unavailable / the profile declares no weather context.
  function setSunTimes(times) {
    const sunrise = times ? Date.parse(times.sunrise) : NaN;
    const sunset = times ? Date.parse(times.sunset) : NaN;
    sunTimes = Number.isFinite(sunrise) && Number.isFinite(sunset) ? { sunrise, sunset } : null;
    apply();
  }

  apply();
  const timer = setInterval(apply, tickMs);
  return { apply, choose, setSunTimes, current: () => current, stop: () => clearInterval(timer) };
}
