/**
 * How long a browser may reuse `/api/places/photo/:placeId`'s redirect.
 *
 * The redirect's 302 points at one of Google's signed image URLs, which dies
 * on its own schedule. Whatever we let the browser cache is time it will keep
 * following that URL without asking us again — so the answer can never be
 * longer than the life left in the URL we just handed over.
 *
 * A fixed value is the trap: half an hour granted on top of a URL with one
 * minute left is twenty-nine minutes of a broken image that no fallback can
 * see, because the browser never reaches the server to be told otherwise.
 */
export const redirectCacheControl = (expiresAt: number, now: number): string => {
  const reuseSeconds = Math.floor((expiresAt - now) / 1000);
  // Seconds or less is not worth a cache entry that outlives its target.
  return reuseSeconds > 0 ? `public, max-age=${reuseSeconds}` : 'no-store';
};
