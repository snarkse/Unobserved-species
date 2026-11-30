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
 * registered and populated in this integration. Its Autumnal and
 * Hibernal day/night slots hold the four approved banners; the other
 * four seasons are deliberately unpopulated and resolve to the neutral
 * fallback. Artwork is never borrowed across seasons or collections.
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

const autumnalDayTokens = {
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
const hibernalNightTokens = {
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
      autumnal: {
        day: { asset: 'backgrounds/twin-cities/autumnal/day.webp', animal: 'Trumpeter Swan', tokens: autumnalDayTokens },
        night: { asset: 'backgrounds/twin-cities/autumnal/night.webp', animal: 'American Beaver', tokens: autumnalNightTokens },
      },
      hibernal: {
        day: { asset: 'backgrounds/twin-cities/hibernal/day.webp', animal: 'Fisher', tokens: hibernalDayTokens },
        night: { asset: 'backgrounds/twin-cities/hibernal/night.webp', animal: 'Great Horned Owl', tokens: hibernalNightTokens },
      },
      // prevernal, vernal, estival, serotinal: deliberately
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
