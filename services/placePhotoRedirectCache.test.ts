/**
 * The reviewer's finding, 2026-11-30 (CGR-20261129-REVIEW-354, finding 1):
 *
 *   「Every GET emits public,max-age=1800 even if its target came from a
 *     nearly expired 50-minute server entry. URL resolved at t0, GET at
 *     t0+49min serves that URL and grants 30min of redirect reuse, through
 *     t0+79min.」
 *
 * It is right, and the consequence is the exact defect this whole change set
 * exists to fix: an image the app cannot recover from, because a cached
 * redirect never reaches the server that would have refreshed it.
 *
 * Asserted here as arithmetic rather than through the route, because the bug
 * was arithmetic — a constant where a subtraction belonged.
 */
import { describe, expect, it } from 'vitest';
import { redirectCacheControl } from './placePhotoRedirectCache';

const minutes = (n: number) => n * 60_000;

describe('how long a photo redirect may be reused', () => {
  it('never grants more reuse than the signed URL has life left', () => {
    const now = Date.now();
    // The reviewer's example: a 50-minute entry read at minute 49.
    expect(redirectCacheControl(now + minutes(1), now)).toBe('public, max-age=60');
  });

  it('gives a fresh entry its full remaining life', () => {
    const now = Date.now();
    expect(redirectCacheControl(now + minutes(50), now)).toBe('public, max-age=3000');
  });

  it('refuses to be cached at all once the target is spent', () => {
    const now = Date.now();
    expect(redirectCacheControl(now, now)).toBe('no-store');
    expect(redirectCacheControl(now - minutes(5), now)).toBe('no-store');
    // Sub-second remainders round down to nothing rather than up to a second.
    expect(redirectCacheControl(now + 900, now)).toBe('no-store');
  });

  it('is always at most the entry life, for every point inside it', () => {
    const now = Date.now();
    for (let elapsed = 0; elapsed <= 50; elapsed += 5) {
      const expiresAt = now + minutes(50) - minutes(elapsed);
      const header = redirectCacheControl(expiresAt, now);
      const granted = header === 'no-store' ? 0 : Number(header.split('max-age=')[1]);
      expect(now + granted * 1000).toBeLessThanOrEqual(expiresAt);
    }
  });
});
