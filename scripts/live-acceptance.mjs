#!/usr/bin/env node
/* Controlled live acceptance smoke test.
 *
 * Default mode is OFFLINE: it verifies the shipped configuration, the
 * Stage 1 profile structures, and the Home Base county set without any
 * network traffic, and it never runs a synchronization.
 *
 * With --live it additionally makes exactly ONE small iNaturalist
 * request (the configured user's public profile) and checks that the
 * returned login matches data/config.json. That is the whole live
 * surface of this script: no species_counts sweeps, no observation
 * scans, no full sync. Treat a --live result as a smoke test only; it
 * is not a substitute for the fixture-based suite (`npm test`) or for
 * watching a real sync in a browser.
 */
import { readFile } from 'node:fs/promises';
import { buildUserProfile, buildGeographicProfile, buildProfileRegistry, createSessionState } from '../src/profiles.js';

const config = JSON.parse(await readFile(new URL('../data/config.json', import.meta.url), 'utf8'));
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` - ${detail}` : ''}`);
  if (!ok) failures++;
};

const user = buildUserProfile(config);
check('User Profile identity', user.inaturalistUsername === 'ahoppe2025' && user.inaturalistUserId === 9701310,
  `${user.inaturalistUsername} / ${user.inaturalistUserId}`);

const geo = buildGeographicProfile(config);
check('Home Base county set', geo.counties.length === 35 && geo.type === 'home-base',
  `${geo.counties.length} counties`);
check('County place IDs match the config pool-test set',
  JSON.stringify(geo.counties.map(c => c.place_id)) === JSON.stringify(config['pool_test_2026-11-28'].places));

const session = createSessionState(buildProfileRegistry(config));
check('Fresh session starts on Home Base', session.activeGeographicProfileId === session.homeBaseId, session.activeGeographicProfileId);

if (process.argv.includes('--live')) {
  try {
    const res = await fetch(`https://api.inaturalist.org/v1/users/${user.inaturalistUserId}`, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const login = body?.results?.[0]?.login;
    check('Live user lookup (single request)', login === user.inaturalistUsername, `API returned login ${login}`);
  } catch (e) {
    check('Live user lookup (single request)', false, e.message);
  }
} else {
  console.log('SKIP  Live user lookup - offline mode; pass --live for the single-request smoke test');
}

if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('Live acceptance (offline portion) passed.');
