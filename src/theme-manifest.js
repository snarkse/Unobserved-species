/* Twin Cities Unobserved Species Search - geographic seasonal theme
 * manifest (Stage 2A aesthetic integration, milestone M2)
 *
 * This module is PURE DATA + A PURE RESOLVER. It has no DOM, no
 * storage, no fetch, and no clock. It is the single data home for the
 * seasonal artwork system:
 *
 *   - the registered artwork collections, keyed by collection id;
 *   - which geographic profile ids map to which collection (artwork
 *     selection follows the ACTIVE GEOGRAPHIC PROFILE - never the
 *     user's physical location or account location);
 *   - per-season, per-lighting-period asset paths, spotlight animal
 *     names (used for the Sunrise/Moonrise control's accessible
 *     labels), and the palette tokens sampled from each artwork;
 *   - the neutral fallback entry used whenever a slot is unpopulated.
 *
 * Geographic rules are registered here AS DATA - never as conditionals
 * in rendering code. Only the Twin Cities / Minnesota collection is
 * registered and populated in this integration. Its Autumnal, Hibernal,
 * and Prevernal day/night slots hold the six approved banners; the
 * other three seasons are deliberately unpopulated and resolve to the
 * neutral fallback. Artwork is never borrowed across seasons or
 * collections. (The Prevernal pair was supplied by Elijah on
 * 2026-11-30 as 1920x1280 PNGs and converted to WebP at quality 92 -
 * a format conversion only, no art change; see the addendum in
 * REFINED-DASHBOARD-REPORT.md for source/output checksums.)
 *
 * Season keys are the lowercase names of the candidate's six-season
 * calendar (ECO_SEASONS in src/app.js): prevernal, vernal, estival,
 * serotinal, autumnal, hibernal. This module contains no calendar of
 * its own; the presentation module (src/seasonal-theme.js) is handed
 * the season the app already computed.
 *
 * Token values were sampled from the approved artwork and are
 * transcribed verbatim from the reference Space's theme.css token
 * tables (fade, fade-band, bubble, header-accent + text, band - each
 * with light and dark variants; fade-band is appearance-independent).
 * The same values form the token layer in styles.css; a unit test
 * checks the two transcriptions against each other.
 *
 * CURATION PROCEDURE (Phase 2, 2026-11-30): every palette in this
 * manifest - the per-slot UI token sets and the daypart modifier
 * overlays below - is curated at asset-preparation time, by hand,
 * from the approved artwork for that slot: colours are sampled from
 * the artwork file offline, adjusted for legibility against the
 * WCAG thresholds the test suite asserts, and written here as data.
 * Nothing in the application samples an image at runtime, and no
 * palette is ever derived from an image in the browser. Adding a
 * banner means repeating this offline procedure for its slot and
 * recording the resulting values here - the resolver below only ever
 * looks values up.
 *
 * DAYPART MODIFIERS (Phase 2): a populated DAY slot may additionally
 * carry `dayModifiers` - curated overlays for three automatic
 * dayparts (morning: slightly warmer and brighter; midday: clearer
 * and more neutral; evening/sunset: warmer amber/copper). An overlay
 * may touch only environmental tokens (surface, raised, border,
 * control, accentMuted); text, text2, accent, accent2,
 * controlSelected, onAccent, and focus are never modified, so
 * data-bearing and status colours are identical in every daypart.
 * Night slots carry no modifiers. The presentation module computes
 * the daypart from the day's sunrise/sunset; resolveUiTokens applies
 * the overlay only when a daypart is supplied for a day slot that
 * declares one, and otherwise returns the slot's unmodified palette.
 */

export const THEME_SEASON_KEYS = ['prevernal', 'vernal', 'estival', 'serotinal', 'autumnal', 'hibernal'];

// The neutral fallback: no artwork, no banner tokens. Presentation
// falls back to the application's own palette and no banner layer.
export const THEME_FALLBACK = Object.freeze({
  asset: null,
  animal: null,
  tokens: null,
  fallback: true,
});

/* Dynamic UI token sets (Refined Balanced Dashboard, D6). Each
 * populated slot additionally carries a full interface palette - the
 * twelve required tokens (surface, card, raised, text, text2, border,
 * accent, accent2, accentMuted, control, controlSelected, focus) plus
 * onAccent (the text colour that sits on accent / selected-control
 * surfaces) - in independently curated light and dark variants drawn
 * from the banner artwork's own colour family and adjusted for
 * legibility. src/seasonal-theme.js resolves these at runtime and
 * applies them as CSS custom properties; they are NOT transcribed
 * into CSS selector tables. The neutral fallback pair below is the
 * candidate's existing base palette, so an unpopulated state renders
 * exactly as the pre-dashboard application did. */
export const UI_TOKEN_KEYS = ['surface', 'card', 'raised', 'text', 'text2', 'border', 'accent', 'accent2', 'accentMuted', 'control', 'controlSelected', 'onAccent', 'focus'];

export const FALLBACK_UI_TOKENS = {
  light: { surface: '#f7f5ef', card: '#fffefa', raised: '#ffffff', text: '#172b3a', text2: '#405461', border: '#d9dedc', accent: '#16324f', accent2: '#28668a', accentMuted: '#5f6f7a', control: '#f7f4ed', controlSelected: '#16324f', onAccent: '#ffffff', focus: '#4e819e' },
  dark: { surface: '#0d1821', card: '#14232e', raised: '#1a2c39', text: '#e8f0f4', text2: '#b9cbd6', border: '#2c4252', accent: '#7cc3ea', accent2: '#8fc3e8', accentMuted: '#93a9b8', control: '#1d303f', controlSelected: '#7cc3ea', onAccent: '#0d2233', focus: '#7cc3ea' },
};

const autumnalDayTokens = {
  ui: {
    light: { surface: '#f6f1e3', card: '#fffdf4', raised: '#ffffff', text: '#21332b', text2: '#4a5d50', border: '#d5c9ab', accent: '#2f4f3e', accent2: '#9c6d1e', accentMuted: '#5f7f78', control: '#efe8d3', controlSelected: '#2f4f3e', onAccent: '#ffffff', focus: '#1f6f9f' },
    dark: { surface: '#16211b', card: '#1f2f26', raised: '#2a4034', text: '#edf3ea', text2: '#b7c9b8', border: '#3c5747', accent: '#a9c795', accent2: '#dcb45e', accentMuted: '#7fa393', control: '#2a4034', controlSelected: '#a9c795', onAccent: '#16200f', focus: '#8fc1d9' },
  },
  dayModifiers: {
    light: {
      morning: { surface: '#f8f2df', raised: '#ffffff', border: '#dcc9a0', control: '#f3ead2', accentMuted: '#6d8474' },
      midday: { surface: '#f4f1e8', raised: '#ffffff', border: '#d3cdbd', control: '#edeade', accentMuted: '#66766e' },
      evening: { surface: '#f5ecd7', raised: '#fffaf0', border: '#d9b98c', control: '#f0dfbc', accentMuted: '#7d7263' },
    },
    dark: {
      morning: { surface: '#1a241c', raised: '#2f4433', border: '#44593f', control: '#2f4433', accentMuted: '#87a58c' },
      midday: { surface: '#171f1e', raised: '#2b3d3a', border: '#3e5148', control: '#2b3d3a', accentMuted: '#7e968b' },
      evening: { surface: '#1d211a', raised: '#3a3a2c', border: '#5a4a33', control: '#3a3a2c', accentMuted: '#a08d6d' },
    },
  },
  fade: { light: '#c6dbe1', dark: '#2c4753' },
  fadeBand: '#5d6b67',
  bubble: { light: 'rgb(224 238 238 / 0.62)', dark: 'rgb(34 54 58 / 0.62)' },
  headerAccent: { light: '#2f4f3e', dark: '#a9c795' },
  headerAccentText: { light: '#ffffff', dark: '#16200f' },
  band: {
    light: 'linear-gradient(90deg, #46685a, #759092, #c49a2a)',
    dark: 'linear-gradient(90deg, #2c4753, #5d7a80, #b98f24)',
  },
};
const autumnalNightTokens = {
  ui: {
    light: { surface: '#edf1f4', card: '#fbfdfe', raised: '#ffffff', text: '#1c2f40', text2: '#47617a', border: '#bccfdb', accent: '#274b66', accent2: '#3d7ca3', accentMuted: '#628198', control: '#e0eaf1', controlSelected: '#274b66', onAccent: '#ffffff', focus: '#1f6f9f' },
    dark: { surface: '#101e2b', card: '#182b3d', raised: '#21374e', text: '#e8f1f8', text2: '#aec4d8', border: '#31506e', accent: '#8fc1d9', accent2: '#6fa8c4', accentMuted: '#5f829e', control: '#21374e', controlSelected: '#8fc1d9', onAccent: '#0b2233', focus: '#a9d3ea' },
  },
  fade: { light: '#a9bfd1', dark: '#1d354c' },
  fadeBand: '#192b3c',
  bubble: { light: 'rgb(208 224 238 / 0.62)', dark: 'rgb(23 40 56 / 0.62)' },
  headerAccent: { light: '#274b66', dark: '#8fc1d9' },
  headerAccentText: { light: '#ffffff', dark: '#0b2233' },
  band: {
    light: 'linear-gradient(90deg, #2c4a63, #4a86a0, #a9bfd1)',
    dark: 'linear-gradient(90deg, #274b66, #4a86a0, #8fc1d9)',
  },
};
const hibernalDayTokens = {
  ui: {
    light: { surface: '#edf0f5', card: '#fcfdff', raised: '#ffffff', text: '#222e3a', text2: '#4b5c6f', border: '#c3d0df', accent: '#313e33', accent2: '#4f7189', accentMuted: '#71879c', control: '#e2eaf1', controlSelected: '#313e33', onAccent: '#ffffff', focus: '#2c5f8a' },
    dark: { surface: '#17222f', card: '#212f40', raised: '#2c4055', text: '#edf2f8', text2: '#b9cbdd', border: '#3a546e', accent: '#b0c2b4', accent2: '#93aec6', accentMuted: '#71879c', control: '#2c4055', controlSelected: '#b0c2b4', onAccent: '#14231a', focus: '#aec6e8' },
  },
  dayModifiers: {
    light: {
      morning: { surface: '#f0efe9', raised: '#ffffff', border: '#cdc2ae', control: '#e9e4d4', accentMuted: '#7d8474' },
      midday: { surface: '#eef0f2', raised: '#ffffff', border: '#c6ccd2', control: '#e4e8ea', accentMuted: '#71808c' },
      evening: { surface: '#efe9dc', raised: '#fffaf2', border: '#d3ba96', control: '#eadfc6', accentMuted: '#8a7a63' },
    },
    dark: {
      morning: { surface: '#1a232a', raised: '#30424a', border: '#42584f', control: '#30424a', accentMuted: '#7d8f83' },
      midday: { surface: '#181f26', raised: '#2d3a44', border: '#3c4a56', control: '#2d3a44', accentMuted: '#71808c' },
      evening: { surface: '#1e211c', raised: '#38382c', border: '#57492f', control: '#38382c', accentMuted: '#9c8a68' },
    },
  },
  fade: { light: '#cfdbec', dark: '#2f4256' },
  fadeBand: '#bcc4d2',
  bubble: { light: 'rgb(168 185 207 / 0.62)', dark: 'rgb(34 44 56 / 0.62)' },
  headerAccent: { light: '#313e33', dark: '#b0c2b4' },
  headerAccentText: { light: '#ffffff', dark: '#14231a' },
  band: {
    light: 'linear-gradient(90deg, #313e33, #5f7685, #7a6054)',
    dark: 'linear-gradient(90deg, #232d26, #43596a, #6b5443)',
  },
};
const prevernalDayTokens = {
  ui: {
    light: { surface: '#edf2f8', card: '#fcfdff', raised: '#ffffff', text: '#1d2e3c', text2: '#46586a', border: '#c3d2e2', accent: '#2c4a56', accent2: '#9c5a1e', accentMuted: '#64809a', control: '#e2ebf4', controlSelected: '#2c4a56', onAccent: '#ffffff', focus: '#1f6f9f' },
    dark: { surface: '#14222e', card: '#1d2f40', raised: '#27394e', text: '#ecf3f9', text2: '#b4c8da', border: '#35506a', accent: '#a9c6de', accent2: '#dcab6a', accentMuted: '#7d97ad', control: '#27394e', controlSelected: '#a9c6de', onAccent: '#10222e', focus: '#a9d3ea' },
  },
  dayModifiers: {
    light: {
      morning: { surface: '#f0f0e6', raised: '#ffffff', border: '#ccc0a8', control: '#eae5d2', accentMuted: '#71806e' },
      midday: { surface: '#eef0f2', raised: '#ffffff', border: '#c5ccd4', control: '#e4e9ec', accentMuted: '#677a88' },
      evening: { surface: '#efe8d8', raised: '#fffaf2', border: '#d2b98f', control: '#ebdec0', accentMuted: '#87755f' },
    },
    dark: {
      morning: { surface: '#17231f', raised: '#2b4038', border: '#3d5a4a', control: '#2b4038', accentMuted: '#869b87' },
      midday: { surface: '#151f27', raised: '#28343f', border: '#36454f', control: '#28343f', accentMuted: '#7b8f9c' },
      evening: { surface: '#1b2019', raised: '#36382b', border: '#54482e', control: '#36382b', accentMuted: '#9d8c6a' },
    },
  },
  fade: { light: '#c3d5ea', dark: '#33465e' },
  fadeBand: '#9e9089',
  bubble: { light: 'rgb(214 228 243 / 0.62)', dark: 'rgb(30 44 62 / 0.62)' },
  headerAccent: { light: '#2c4a56', dark: '#a9c6de' },
  headerAccentText: { light: '#ffffff', dark: '#10222e' },
  band: {
    light: 'linear-gradient(90deg, #46514e, #7897b2, #c2d3e9)',
    dark: 'linear-gradient(90deg, #22303c, #46586e, #8fb0d0)',
  },
};
const prevernalNightTokens = {
  ui: {
    light: { surface: '#e9eef6', card: '#fafcff', raised: '#ffffff', text: '#1a283e', text2: '#435771', border: '#bccbdd', accent: '#1c3050', accent2: '#476ca3', accentMuted: '#7188a8', control: '#dde7f2', controlSelected: '#1c3050', onAccent: '#ffffff', focus: '#2c5a8a' },
    dark: { surface: '#0a1524', card: '#122136', raised: '#1a2c47', text: '#e9f0fa', text2: '#b0c4de', border: '#2b4464', accent: '#b8cde8', accent2: '#82a0c4', accentMuted: '#5f7ea3', control: '#1a2c47', controlSelected: '#b8cde8', onAccent: '#0a1a2e', focus: '#c9dcf4' },
  },
  fade: { light: '#aebfd8', dark: '#16283f' },
  fadeBand: '#3b4559',
  bubble: { light: 'rgb(150 172 205 / 0.62)', dark: 'rgb(10 20 36 / 0.62)' },
  headerAccent: { light: '#16283f', dark: '#b8cde8' },
  headerAccentText: { light: '#ffffff', dark: '#0a1a2e' },
  band: {
    light: 'linear-gradient(90deg, #13233b, #2a3c5a, #4d6182)',
    dark: 'linear-gradient(90deg, #0a1626, #1e2e47, #5f7ea3)',
  },
};
const hibernalNightTokens = {
  ui: {
    light: { surface: '#e8edf6', card: '#fafcff', raised: '#ffffff', text: '#1b2a3e', text2: '#43576e', border: '#b9c8dc', accent: '#12233b', accent2: '#476ca3', accentMuted: '#7188a8', control: '#dbe5f1', controlSelected: '#12233b', onAccent: '#ffffff', focus: '#2c5a8a' },
    dark: { surface: '#0b1626', card: '#132339', raised: '#1b3049', text: '#e9f0fa', text2: '#b2c6de', border: '#2c4a6b', accent: '#aec6e8', accent2: '#7b96bf', accentMuted: '#5f7ea3', control: '#1b3049', controlSelected: '#aec6e8', onAccent: '#0a1f33', focus: '#c3d7f2' },
  },
  fade: { light: '#b1c0d8', dark: '#12233b' },
  fadeBand: '#637aa0',
  bubble: { light: 'rgb(115 143 187 / 0.62)', dark: 'rgb(12 26 44 / 0.62)' },
  headerAccent: { light: '#12233b', dark: '#aec6e8' },
  headerAccentText: { light: '#ffffff', dark: '#0a1f33' },
  band: {
    light: 'linear-gradient(90deg, #0c1a32, #1a3358, #738fbb)',
    dark: 'linear-gradient(90deg, #0a1526, #1a3358, #7b96bf)',
  },
};

export const THEME_COLLECTIONS = {
  'twin-cities': {
    id: 'twin-cities',
    // Geographic profile ids that select this collection. The Twin
    // Cities Home Base's configured centre state is MN (data/config.json
    // centre.state), recorded here for the state-based selection rules:
    // a Minnesota home base or travel site uses Minnesota artwork; a
    // Wisconsin profile would use a Wisconsin collection when one is
    // registered (none is, yet - it would resolve to the fallback,
    // never to borrowed Minnesota artwork).
    profileIds: ['home-base-twin-cities'],
    homeState: 'MN',
    seasons: {
      prevernal: {
        day: { asset: 'backgrounds/twin-cities/prevernal/day.webp', animal: 'American Robin', tokens: prevernalDayTokens },
        night: { asset: 'backgrounds/twin-cities/prevernal/night.webp', animal: 'American Woodcock', tokens: prevernalNightTokens },
      },
      autumnal: {
        day: { asset: 'backgrounds/twin-cities/autumnal/day.webp', animal: 'Trumpeter Swan', tokens: autumnalDayTokens },
        night: { asset: 'backgrounds/twin-cities/autumnal/night.webp', animal: 'American Beaver', tokens: autumnalNightTokens },
      },
      hibernal: {
        day: { asset: 'backgrounds/twin-cities/hibernal/day.webp', animal: 'Fisher', tokens: hibernalDayTokens },
        night: { asset: 'backgrounds/twin-cities/hibernal/night.webp', animal: 'Great Horned Owl', tokens: hibernalNightTokens },
      },
      // vernal, estival, serotinal: deliberately
      // unpopulated - they resolve to THEME_FALLBACK.
    },
  },
};

// The collection a geographic profile selects, or null when the
// profile maps to no registered collection (the presentation then
// uses the neutral fallback).
export function collectionForProfile(profileId) {
  if (!profileId) return null;
  for (const collection of Object.values(THEME_COLLECTIONS)) {
    if (collection.profileIds.includes(profileId)) return collection.id;
  }
  return null;
}

// Pure resolution: (collectionId, seasonName, lightingPeriod) ->
// { collectionId, season, period, asset, animal, tokens, fallback }.
// seasonName is matched case-insensitively against the six-season
// keys (the app hands over ECO_SEASONS names such as 'Autumnal').
// period is 'day' or 'night' (anything else resolves as 'day').
// Unregistered collections and unpopulated slots resolve to the
// neutral fallback - never to another season's or collection's art.
export function resolveTheme(collectionId, seasonName, period) {
  const season = String(seasonName ?? '').toLowerCase();
  const lighting = period === 'night' ? 'night' : 'day';
  const collection = collectionId ? THEME_COLLECTIONS[collectionId] : undefined;
  const slot = collection?.seasons?.[season]?.[lighting];
  if (!collection || !slot) {
    return {
      collectionId: collection ? collection.id : null,
      season: THEME_SEASON_KEYS.includes(season) ? season : null,
      period: lighting,
      ...THEME_FALLBACK,
    };
  }
  return {
    collectionId: collection.id,
    season,
    period: lighting,
    asset: slot.asset,
    animal: slot.animal,
    tokens: slot.tokens,
    fallback: false,
  };
}

// The automatic dayparts a DAY slot's palette can be modified by
// (Phase 2). Night slots have no dayparts.
export const DAYPARTS = ['morning', 'midday', 'evening'];

// The only tokens a daypart overlay may touch: environmental tokens.
// Text, accents, selected-control, on-accent, and focus tokens are
// data-bearing or legibility-critical and are never modified.
export const DAYPART_TOKENS = ['surface', 'raised', 'border', 'control', 'accentMuted'];

// Pure: the dynamic UI token set for a theme state and appearance
// (Refined Balanced Dashboard, D6). Resolution follows the approved
// order - active geographic profile (via its collection), ecological
// season, available banner + selected period, then appearance - and
// returns the slot's curated palette for that appearance, or the
// neutral fallback palette when the slot is unpopulated. A palette is
// never borrowed across seasons or collections: an unpopulated state
// gets the fallback pair, not a neighbouring banner's colours.
//
// The optional `daypart` (Phase 2) applies the slot's curated
// daypart modifier overlay when - and only when - the resolved slot
// is a populated DAY slot that declares one for that daypart and
// appearance. Night slots, fallback states, unknown dayparts, and an
// omitted daypart all return the unmodified palette, and the result
// then reports `daypart: null`; when an overlay is applied the result
// reports the daypart it applied.
export function resolveUiTokens(collectionId, seasonName, period, appearance, daypart = null) {
  const ap = appearance === 'dark' ? 'dark' : 'light';
  const resolved = resolveTheme(collectionId, seasonName, period);
  if (!resolved.fallback && resolved.tokens?.ui) {
    const base = resolved.tokens.ui[ap];
    const overlay = resolved.period === 'day' && DAYPARTS.includes(daypart)
      ? resolved.tokens.dayModifiers?.[ap]?.[daypart]
      : null;
    if (overlay) {
      const tokens = { ...base };
      for (const key of DAYPART_TOKENS) if (overlay[key]) tokens[key] = overlay[key];
      return { tokens, appearance: ap, source: 'banner', fallback: false, season: resolved.season, period: resolved.period, daypart };
    }
    return { tokens: base, appearance: ap, source: 'banner', fallback: false, season: resolved.season, period: resolved.period, daypart: null };
  }
  return { tokens: FALLBACK_UI_TOKENS[ap], appearance: ap, source: 'fallback', fallback: true, season: resolved.season, period: resolved.period, daypart: null };
}
