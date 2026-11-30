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
 * Daypart modifiers (Phase 2): within the day slot, the palette -
 * never the artwork - is refined by an automatic daypart (morning /
 * midday / evening) computed from the same sunrise/sunset instants
 * and the existing tick. The overlays themselves are curated data in
 * src/theme-manifest.js (environmental tokens only); this module
 * only computes which daypart it is. Night slots are never modified,
 * and unknown sun times fall back to the unmodified daytime palette.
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
import { collectionForProfile, resolveTheme, resolveUiTokens } from './theme-manifest.js';

export const BG_OVERRIDE_KEY = 'tcus-bg-override';

/* Dynamic theme tokens (Refined Balanced Dashboard, D6).
 *
 * The resolved manifest palette is applied at runtime as inline CSS
 * custom properties on <html>: this mapping is the single delivery
 * mechanism for the interface palette, and every themed component
 * consumes the variables below. (The styles.css banner tables remain
 * only as the pre-script first-paint fallback for the banner's own
 * fade/bubble values; no component's palette depends on them once
 * this module has run.) The mapping covers the application's existing
 * semantic variables so no component keeps a fixed palette: surfaces,
 * text, borders, control surfaces, selected-control surfaces, accents
 * and the focus indicator all follow the active banner - or the
 * neutral fallback palette in an unpopulated state, whose values are
 * the application's original base palette. Deliberately NOT themed:
 * data-bearing colours (county colours, ECO_SEASONS season colours,
 * rarity/recency/introduced status pills, sync-state colours, Find
 * verdict colours), which keep their own meaning in every state. */
export function hexToRgba(hex, alpha) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function cssVarsFor(uiTokens, resolved, appearance) {
  const t = uiTokens;
  const vars = {
    '--bg': t.surface, '--paper': t.surface,
    '--surface': t.card, '--card': t.card, '--surface-2': t.surface, '--raised': t.raised,
    '--text': t.text, '--ink': t.text, '--heading': t.text, '--name': t.text,
    '--text-2': t.text2, '--muted': t.text2, '--faint': t.text2, '--hero-sub': t.text2,
    '--border': t.border, '--line': t.border, '--border-soft': t.border, '--border-strong': t.border, '--border-dash': t.border,
    '--chip-border': t.border, '--field-border': t.border, '--btn-border': t.border,
    '--pool': t.accent, '--accent': t.accent, '--link': t.accent2, '--weather-place': t.accent2,
    '--chip-bg': t.control, '--tab-bg': t.control, '--btn-bg': t.control, '--field-bg': t.card,
    '--photo-bg': t.control, '--viewport-bg': t.control, '--icon-bg': t.control,
    '--tab-active-bg': t.controlSelected, '--btn-active-bg': t.controlSelected,
    '--tab-active-text': t.onAccent, '--btn-active-text': t.onAccent,
    '--focus-border': t.focus, '--focus-ring': hexToRgba(t.focus, 0.28),
    '--active-header-accent': t.accent, '--active-header-accent-text': t.onAccent,
    '--ui-surface': t.surface, '--ui-card': t.card, '--ui-raised': t.raised, '--ui-text': t.text, '--ui-text-2': t.text2,
    '--ui-border': t.border, '--ui-accent': t.accent, '--ui-accent-2': t.accent2, '--ui-accent-muted': t.accentMuted,
    '--ui-control': t.control, '--ui-control-selected': t.controlSelected, '--ui-on-accent': t.onAccent, '--ui-focus': t.focus,
  };
  if (resolved && !resolved.fallback && resolved.tokens) {
    const ap = appearance === 'dark' ? 'dark' : 'light';
    vars['--active-fade'] = resolved.tokens.fade[ap];
    vars['--active-fade-band'] = resolved.tokens.fadeBand;
    vars['--active-bubble'] = resolved.tokens.bubble[ap];
    vars['--active-band'] = resolved.tokens.band[ap];
  } else {
    vars['--active-fade'] = t.surface;
    vars['--active-fade-band'] = t.surface;
    vars['--active-bubble'] = t.card;
    vars['--active-band'] = t.border;
  }
  return vars;
}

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

// Pure: the automatic daypart for an instant within the day slot
// (Phase 2). Morning is the first quarter of daylight (slightly
// warmer/brighter), midday the middle half (clearer/more neutral),
// evening the final quarter (warmer amber/copper); the manifest
// holds the curated overlay for each. Returns null whenever no
// modifier may apply: unknown sun times, or an instant outside the
// sunrise -> sunset span (night gets no modifiers).
export function daypartFor(nowMs, sunriseMs, sunsetMs) {
  if (!Number.isFinite(nowMs) || !Number.isFinite(sunriseMs) || !Number.isFinite(sunsetMs)) return null;
  if (sunsetMs <= sunriseMs || nowMs < sunriseMs || nowMs >= sunsetMs) return null;
  const fraction = (nowMs - sunriseMs) / (sunsetMs - sunriseMs);
  return fraction < 0.25 ? 'morning' : fraction < 0.75 ? 'midday' : 'evening';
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

  // D6: apply the resolved palette at runtime as inline custom
  // properties. The appearance axis is the <html> data-theme value
  // (saved tcus-theme preference or device preference, owned by
  // src/app.js); this module only reads it, and re-applies when it
  // changes (see the observer below).
  // Phase 2: when the EFFECTIVE period is the day slot, the automatic
  // daypart computed from the already-held sun times and the existing
  // tick's instant selects the manifest's curated modifier overlay
  // for the palette (the same effective period selects artwork and
  // palette together, exactly as the override already couples them).
  // Unknown sun times yield no daypart and therefore the unmodified
  // daytime palette. No new timers, requests, or storage are involved:
  // the value is recomputed inside the existing apply() on its
  // existing 60-second tick.
  function applyTokens(resolved, effPeriod) {
    const appearance = root.dataset.theme === 'dark' ? 'dark' : 'light';
    const daypart = effPeriod === 'day' ? daypartFor(now(), sunTimes?.sunrise, sunTimes?.sunset) : null;
    const ui = resolveUiTokens(collectionForProfile(getProfileId?.()), getSeasonName?.(), effPeriod, appearance, daypart);
    const vars = cssVarsFor(ui.tokens, resolved, appearance);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    return ui;
  }

  function apply() {
    const collectionId = collectionForProfile(getProfileId?.());
    const seasonName = getSeasonName?.();
    const sun = sunPeriod(now(), sunTimes?.sunrise, sunTimes?.sunset);
    const eff = effectivePeriod(sun, readOverride());
    if (eff.overrideStale) clearOverride();
    const resolved = resolveTheme(collectionId, seasonName, eff.period);
    const ui = applyTokens(resolved, eff.period);
    current = { ...resolved, sunPeriod: sun, overrideActive: eff.overrideActive, uiSource: ui.source, daypart: ui.daypart ?? null };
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
      // D5: the banner toggle is displayed only when the active
      // profile has at least two actual banner choices for the
      // current season; a single available banner (or none) shows no
      // toggle, since there is nothing to choose between.
      control.hidden = daySlot.fallback || nightSlot.fallback;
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
  // Re-resolve the palette when the appearance changes (the Light/
  // Dark toggle in src/app.js flips data-theme on <html>). Only the
  // data-theme attribute is observed; this module's own data-banner-*
  // writes do not retrigger it.
  let observer = null;
  if (typeof MutationObserver !== 'undefined' && root) {
    observer = new MutationObserver(() => apply());
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }
  return { apply, choose, setSunTimes, current: () => current, stop: () => { clearInterval(timer); observer?.disconnect(); } };
}
