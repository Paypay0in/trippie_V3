/**
 * Three properties of `/api/places/photo/:placeId` that are invisible in any
 * response, so they are asserted against the source — the same reason
 * `placeDetailsStaysOffEnterprise` reads `server.ts` instead of calling it.
 *
 * All three are reviewer findings on the published diff
 * (CGR-20261129-REVIEW-354) and all three fail the same way: silently, and in
 * the direction of paying Google more or showing a blank card.
 *
 *   1. The redirect's reuse window must be computed, not constant. A fixed
 *      `max-age=1800` on a URL with a minute left is half an hour in which a
 *      browser follows a dead redirect and never asks us again.
 *   2. A photo resource name is cached for a month, and a photo can be removed
 *      from a place inside that month. If every media lookup for cached names
 *      fails, the names are the suspect and must be dropped and re-asked —
 *      otherwise one deleted photo blanks a card for thirty days.
 *   3. Concurrent misses for one place must collapse into one lookup. Ten
 *      cards for the same place rendering together is the normal case, not the
 *      edge case, and without this it is ten Details calls.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = readFileSync(join(process.cwd(), 'server.ts'), 'utf8');

/** The redirect route's body, from its own line to the handler after it. */
const redirectRoute = (): string => {
  const start = source.indexOf('app.get("/api/places/photo/:placeId"');
  expect(start).toBeGreaterThan(-1);
  const next = source.indexOf('app.post(', start + 1);
  return source.slice(start, next === -1 ? undefined : next);
};

/** The shared resolver's body, from its declaration to the comment after it. */
const resolver = (): string => {
  const start = source.indexOf('const placePhotoUrls = async');
  expect(start).toBeGreaterThan(-1);
  const next = source.indexOf('app.get(', start + 1);
  return source.slice(start, next === -1 ? undefined : next);
};

describe('the photo redirect route', () => {
  it('derives its reuse window instead of hard-coding one', () => {
    const route = redirectRoute();
    expect(route).toContain('redirectCacheControl');
    expect(route).not.toMatch(/max-age=\d/);
  });

  it('reads the expiry of the entry it is serving', () => {
    expect(redirectRoute()).toContain('expiresAt');
  });
});

describe('the shared photo resolver', () => {
  it('drops a cached resource name when every media lookup for it fails', () => {
    const body = resolver();
    expect(body).toContain('placePhotoNamesCache.delete(placeId)');
    // The retry is conditional on the names having come from cache: a fresh
    // Details call that resolves to nothing must not be asked for twice.
    expect(body).toContain('namesWereCached');
  });

  it('collapses concurrent misses for one place into a single lookup', () => {
    const body = resolver();
    expect(body).toContain('placePhotoInFlight.get(placeId)');
    expect(body).toContain('placePhotoInFlight.set(placeId');
    // And always releases it, or one failure would wedge the place forever.
    expect(body).toContain('finally');
    expect(body).toContain('placePhotoInFlight.delete(placeId)');
  });
});
