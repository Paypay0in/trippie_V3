import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommunityPost } from '../types';
import { ImageablePlace, resolveSavedPlaceImage, SavedPlaceImageResult } from '../services/savedPlaceImageService';

/**
 * A saved place's picture, with the four fallbacks it has always had.
 *
 * 「要有圖」 — the 規劃 shortlist drew twenty-six restaurants as names, a tag
 * and a note. A photo is how a place is recognised; without it a list of
 * twenty-six is twenty-six strings to read in full.
 *
 * Lifted out of the collection detail screen rather than written again. The
 * fallbacks are the stored photo, the source post's cover, Google's photo for
 * that place id, then a stock image — and this project has now lost that chain
 * four times by rebuilding it one field at a time somewhere else.
 *
 * `resolveSavedPlaceImage` caches per place for the life of the page, across
 * every screen using it, so a collection opened before this one costs nothing
 * here.
 */
export const PlaceThumbnail: React.FC<{
  /**
   * The place, as the chain needs it. A saved record fits; so does the
   * itinerary picker's option, which is a group of saves rather than one.
   */
  saved: ImageablePlace;
  sourcePost?: CommunityPost;
  /** Side length in pixels. The collection uses 112; a list row wants less. */
  size?: number;
  className?: string;
}> = ({ saved, sourcePost, size = 112, className = 'rounded-[14px]' }) => {
  const { t } = useTranslation();
  const [imageResult, setImageResult] = useState<SavedPlaceImageResult | null>(null);
  const [loading, setLoading] = useState(true);
  /*
    Which URLs this place has already been given and seen fail.

    A candidate is offered at most once per place: two links of the chain can
    name the same image, and following it twice would show the same broken
    frame twice and — where the second link is a lookup — pay for it again.
  */
  const [spent, setSpent] = useState<string[]>([]);

  /*
    Identity, as the chain understands it. A different place, or a different
    stored URL for the same place, is a fresh chain: the spent list and the
    failure state reset, because what failed belonged to the old one.
  */
  const identity = `${saved.placeId ?? ''}|${saved.country}|${saved.city}|${saved.placeName}|${saved.placePhotoUrl ?? ''}|${sourcePost?.coverImage ?? ''}`;
  /*
    Which walk is the live one — a number that only ever goes up, never the
    identity text.

    A lookup started for one place can land after the component has been handed
    another, and comparing identities is not enough to drop it: A → B → A
    arrives back at the same text, so an answer from the *first* A would pass
    the check and overwrite the second A's chain, spent list and terminal
    state. A generation cannot be mistaken for itself, and the cleanup that
    invalidates it also runs on unmount, so a resolved lookup for a component
    that is gone writes nothing.
  */
  const walk = useRef(0);
  /* The furthest failure already acted on, so a repeated `onError` for the
     same image cannot start a second walk from a step already left behind. */
  const advancedPast = useRef(-1);

  useEffect(() => {
    const generation = (walk.current += 1);
    advancedPast.current = -1;
    setLoading(true);
    setSpent([]);
    setImageResult(null);
    resolveSavedPlaceImage(saved, sourcePost).then(result => {
      if (walk.current !== generation) return;
      setImageResult(result);
      setLoading(false);
    });
    // Invalidates this walk on identity change and on unmount alike.
    return () => { walk.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

  /*
    The browser is the only thing that knows a URL did not load — an expired
    signed link resolves to nothing and the resolver cannot see it. So failure
    is where the chain advances: ask for the candidate after the one that
    failed, skipping any already spent, and stop when there are none left.

    Before this, every failure jumped straight to the stock image, so the three
    real fallbacks behind a dead stored URL were never reached.
  */
  const advance = () => {
    const failedResult = imageResult;
    if (!failedResult || failedResult.imageUrl === null) return;
    /*
      One failure moves the chain once. A second `error` event for the same
      image — the browser can emit more than one — would otherwise walk from
      a step already left behind and could re-offer a spent candidate.
    */
    if (failedResult.step <= advancedPast.current) return;
    advancedPast.current = failedResult.step;
    const alreadySpent = [...spent, failedResult.imageUrl];
    setSpent(alreadySpent);
    const generation = walk.current;
    const seek = async (fromStep: number): Promise<void> => {
      const next = await resolveSavedPlaceImage(saved, sourcePost, fromStep);
      // Superseded or unmounted while we were asking: this answer is nobody's.
      if (walk.current !== generation) return;
      // A repeat of something already broken is not a candidate; keep walking.
      if (next.imageUrl && alreadySpent.includes(next.imageUrl)) return seek(next.step + 1);
      setImageResult(next);
    };
    void seek(failedResult.step + 1);
  };

  const imageUrl = imageResult?.imageUrl ?? null;

  return (
    /* Spans, so this can sit inside the button that opens the place. */
    <span className="block shrink-0">
      {/*
        A placeholder of the same size, never a gap: a row that is sometimes
        56px tall and sometimes not is a list that jumps while it is read.
      */}
      <span className="relative block" style={{ height: size, width: size }}>
        {loading
          ? <span className={`block h-full w-full animate-pulse bg-slate-100 ${className}`} aria-label={t('places.imageLoading')} />
          : imageUrl === null
            /*
              The chain is spent. A still frame, not an `<img>`: a broken image
              element draws the browser's own torn-page icon, and re-rendering
              one that already failed is how a dead photo becomes a loop.
            */
            ? <span className={`block h-full w-full bg-slate-100 ${className}`} aria-label={saved.placeName} />
            : <img
                src={imageUrl}
                alt={saved.placeName}
                loading="lazy"
                onError={advance}
                className={`h-full w-full object-cover ${className}`}
              />}
      </span>
    </span>
  );
};

export default PlaceThumbnail;
