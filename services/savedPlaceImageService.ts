import { CommunityPost, SavedTravelInspiration } from '../types';
import { fetchPlacePhoto } from './placePhotoService';
import { fetchDestinationImage } from './destinationImageService';

/**
 * The whole of what a picture needs to be found: a name, where it is, the
 * stored photo and Google's id.
 *
 * Stated as the fields actually read rather than the whole saved record,
 * because the itinerary picker holds a place without being a save — it has a
 * group of saves behind it. The alternative was a second chain written against
 * the picker's own shape, and this project has already lost these four
 * fallbacks four times that way. A full `SavedTravelInspiration` still fits.
 */
export type ImageablePlace = Pick<
  SavedTravelInspiration,
  'placeId' | 'country' | 'city' | 'placeName' | 'placePhotoUrl'
>;

export type SavedPlaceImageResult = {
  imageUrl: string | null;
  source: 'source_post' | 'place_photo' | 'free_image' | 'destination_fallback' | 'none';
  query: string;
  /**
   * Which link of the chain this answer came from.
   *
   * Returned because the caller is the only one that learns a URL does not
   * load — the browser tells `onError`, not this module — and to ask for the
   * next candidate it has to say where the last one stopped.
   */
  step: number;
};

const fallbackImage = 'https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=500&q=80';

/**
 * The chain, in the order it has always had.
 *
 * 「我目前有發現行程表上與收藏上的地點 圖片都沒了」. The stored photo URL is one of
 * Google's signed links, which expires, and this app persisted it forever. It
 * is still the first thing tried — it is usually right, and an old record is
 * not erased or distrusted on a guess about its age — but it is no longer the
 * *only* thing tried. A URL that fails to load now advances to the next link
 * instead of leaving a broken frame, which is what the four fallbacks were
 * written for and never got to do.
 *
 * Finite and ordered: every candidate is offered at most once per place, and
 * the last one is a stock image. There is no cycle and no re-entry, so a place
 * whose every candidate fails ends at a placeholder rather than asking again.
 */
const STEPS = ['stored', 'source_post', 'place_photo', 'free_image', 'destination_fallback', 'stock'] as const;
export const SAVED_PLACE_IMAGE_STEPS = STEPS.length;

const sourceOfStep: Record<(typeof STEPS)[number], SavedPlaceImageResult['source']> = {
  stored: 'place_photo',
  source_post: 'source_post',
  place_photo: 'place_photo',
  free_image: 'free_image',
  destination_fallback: 'destination_fallback',
  stock: 'none',
};

/*
  Answers for the paid or networked links only, kept per place for the life of
  the page across every screen. Advancing the chain must not re-ask Google for
  a photo this place already answered, and ten cards for one place rendering
  together must cost one lookup, not ten.
*/
const stepCache = new Map<string, string | null>();
const stepPending = new Map<string, Promise<string | null>>();

/** For tests: the cache lives for the page, which is longer than one case. */
export const clearSavedPlaceImageCache = () => { stepCache.clear(); stepPending.clear(); };

const identityOf = (saved: ImageablePlace) =>
  saved.placeId || `${saved.country}|${saved.city}|${saved.placeName}`;

/** One networked link of the chain, asked once per place and then remembered. */
const lookup = (key: string, ask: () => Promise<string | null>): Promise<string | null> => {
  if (stepCache.has(key)) return Promise.resolve(stepCache.get(key) ?? null);
  const inFlight = stepPending.get(key);
  if (inFlight) return inFlight;
  const request = ask().then(
    url => { stepCache.set(key, url); stepPending.delete(key); return url; },
    () => { stepCache.set(key, null); stepPending.delete(key); return null; },
  );
  stepPending.set(key, request);
  return request;
};

/**
 * A picture for a saved place, starting at `fromStep` of the chain above.
 *
 * `fromStep` is how recovery happens: the first call starts at 0, and a caller
 * whose image failed to load calls again with the step after the one it was
 * given. Walking forward only is what makes this terminate.
 */
export const resolveSavedPlaceImage = async (
  saved: ImageablePlace,
  sourcePost?: CommunityPost,
  fromStep = 0,
): Promise<SavedPlaceImageResult> => {
  const query = `${saved.placeName} ${saved.city} ${saved.country}`.replace(/\s+/g, ' ').trim();
  const cityQuery = `${saved.city} ${saved.country}`.replace(/\s+/g, ' ').trim();
  const identity = identityOf(saved);

  for (let step = Math.max(0, fromStep); step < STEPS.length; step += 1) {
    const name = STEPS[step];
    const found = await (async (): Promise<string | undefined> => {
      switch (name) {
        case 'stored':
          // As persisted, believed as given. Its age is not guessed at here;
          // if it no longer loads, the caller comes back for step 1.
          return saved.placePhotoUrl || undefined;
        case 'source_post':
          return sourcePost?.coverImage || undefined;
        case 'place_photo': {
          if (!saved.placeId) return undefined;
          const url = await lookup(`photo:${saved.placeId}`, async () => (await fetchPlacePhoto(saved.placeId as string))?.imageUrl ?? null);
          return url ?? undefined;
        }
        case 'free_image': {
          const url = await lookup(`image:${identity}:${query}`, async () => (await fetchDestinationImage(query))?.imageUrl ?? null);
          return url ?? undefined;
        }
        case 'destination_fallback': {
          const url = await lookup(`image:${identity}:${cityQuery}`, async () => (await fetchDestinationImage(cityQuery))?.imageUrl ?? null);
          return url ?? undefined;
        }
        case 'stock':
          return fallbackImage;
      }
    })();
    if (found) {
      return {
        imageUrl: found,
        source: sourceOfStep[name],
        query: name === 'destination_fallback' ? cityQuery : query,
        step,
      };
    }
  }

  /*
    Every link offered and spent. `null` is the terminal state, and the caller
    draws a placeholder rather than an image element — a fifth request for a
    sixth candidate is how a broken photo becomes a loop.
  */
  return { imageUrl: null, source: 'none', query, step: STEPS.length };
};
