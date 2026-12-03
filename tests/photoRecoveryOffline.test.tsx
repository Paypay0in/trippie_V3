/**
 * @vitest-environment jsdom
 *
 * 「我目前有發現行程表上與收藏上的地點 圖片都沒了」 — 2026-11-29.
 *
 * The cause: Google's place-photo URL is a signed link that expires in
 * minutes, and this app persisted it forever. On every later render the first
 * link of a four-deep fallback chain returned that dead string, which counts
 * as success, so the three fallbacks behind it never ran and the frame stayed
 * broken.
 *
 * The repair asserted here is that **a URL that fails to load advances the
 * chain** — the browser is the only party that knows an image did not load, so
 * recovery has to start from `onError`, not from a guess about the URL's age.
 *
 * Offline by construction: both lookups are mocked and no image is fetched.
 * jsdom never loads a real `src`, so a load failure is produced the only way
 * it can be in a test — by firing the event the browser would fire.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlaceThumbnail from '../components/PlaceThumbnail';
import { clearSavedPlaceImageCache } from '../services/savedPlaceImageService';

const fetchPlacePhoto = vi.fn();
const fetchDestinationImage = vi.fn();

vi.mock('../services/placePhotoService', () => ({ fetchPlacePhoto: (...args: unknown[]) => fetchPlacePhoto(...args) }));
vi.mock('../services/destinationImageService', () => ({ fetchDestinationImage: (...args: unknown[]) => fetchDestinationImage(...args) }));

const STOCK = 'https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=500&q=80';

const saved = (over: Record<string, unknown> = {}) => ({
  id: 'insp-1',
  savedByUserId: 'user-1',
  country: '韓國',
  city: '釜山',
  placeName: '다고소님',
  placeId: 'g-dago',
  sourcePostId: 'screenshot:a',
  sourceSliceId: 'screenshot:a',
  sourceCreatorId: 'user-1',
  sourceNoteIds: [],
  notes: [],
  savedAt: '2026-10-03T00:00:00.000Z',
  ...over,
}) as never;

const photo = () => screen.getByAltText('다고소님') as HTMLImageElement;
const shown = async (url: string) => { await waitFor(() => expect(photo().src).toBe(url)); };
/** What the browser does to a dead link, which jsdom will not do by itself. */
const failToLoad = async () => { await act(async () => { fireEvent.error(photo()); }); };

beforeEach(() => {
  clearSavedPlaceImageCache();
  fetchPlacePhoto.mockReset();
  fetchDestinationImage.mockReset();
  fetchPlacePhoto.mockResolvedValue(null);
  fetchDestinationImage.mockResolvedValue(null);
});

afterEach(() => { cleanup(); });

describe('a saved place photo that still works', () => {
  it('shows the stored URL and asks nobody anything', async () => {
    render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dago.jpg' })} />);

    await shown('https://stored.example/dago.jpg');
    expect(fetchPlacePhoto).not.toHaveBeenCalled();
    expect(fetchDestinationImage).not.toHaveBeenCalled();
  });

  it('keeps the stored record first even when a source post has a cover', async () => {
    render(
      <PlaceThumbnail
        saved={saved({ placePhotoUrl: 'https://stored.example/dago.jpg' })}
        sourcePost={{ id: 'p1', coverImage: 'https://post.example/cover.jpg' } as never}
      />,
    );

    // Priority is unchanged by this repair: the stored photo is still the
    // record the traveller saved, and it is not displaced on suspicion.
    await shown('https://stored.example/dago.jpg');
  });
});

describe('a stored URL that has expired', () => {
  it('walks to the source post cover rather than straight to stock', async () => {
    render(
      <PlaceThumbnail
        saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })}
        sourcePost={{ id: 'p1', coverImage: 'https://post.example/cover.jpg' } as never}
      />,
    );
    await shown('https://stored.example/dead.jpg');

    await failToLoad();

    await shown('https://post.example/cover.jpg');
  });

  it('reaches Google for the place when there is no source post', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/fresh.jpg' });
    render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })} />);
    await shown('https://stored.example/dead.jpg');

    await failToLoad();

    await shown('https://google.example/fresh.jpg');
    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
  });

  it('walks every remaining link one at a time, in order, each exactly once', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/a.jpg' });
    fetchDestinationImage.mockImplementation(async (query: string) =>
      query.includes('다고소님') ? { imageUrl: 'https://free.example/b.jpg' } : { imageUrl: 'https://free.example/city.jpg' });

    render(
      <PlaceThumbnail
        saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })}
        sourcePost={{ id: 'p1', coverImage: 'https://post.example/cover.jpg' } as never}
      />,
    );

    const expected = [
      'https://stored.example/dead.jpg',
      'https://post.example/cover.jpg',
      'https://google.example/a.jpg',
      'https://free.example/b.jpg',
      'https://free.example/city.jpg',
      STOCK,
    ];
    for (const url of expected) {
      await shown(url);
      await failToLoad();
    }

    // Spent means spent: nothing is offered twice, and the paid lookup was
    // asked for once even though the chain passed through it.
    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
    expect(fetchDestinationImage).toHaveBeenCalledTimes(2);
  });

  it('ends at a terminal placeholder when even the stock image fails', async () => {
    render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })} />);
    await shown('https://stored.example/dead.jpg');

    await failToLoad();
    await shown(STOCK);
    await failToLoad();

    // No image element at all — a broken `<img>` draws the browser's torn
    // page, and re-rendering one that failed is how this becomes a loop.
    await waitFor(() => expect(screen.queryByRole('img')).toBeNull());
    expect(screen.getByLabelText('다고소님')).toBeTruthy();
  });

  it('does not offer the same URL twice when two links name it', async () => {
    // Google answers with the very link that is already dead.
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://stored.example/dead.jpg' });
    fetchDestinationImage.mockResolvedValue({ imageUrl: 'https://free.example/ok.jpg' });

    render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })} />);
    await shown('https://stored.example/dead.jpg');

    await failToLoad();

    await shown('https://free.example/ok.jpg');
  });
});

describe('a place with no stored photo', () => {
  it('starts at the lookups and still ends at stock when all are empty', async () => {
    render(<PlaceThumbnail saved={saved()} />);

    await shown(STOCK);
    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
    expect(fetchDestinationImage).toHaveBeenCalledTimes(2);
  });

  it('asks for a place id only when there is one', async () => {
    render(<PlaceThumbnail saved={saved({ placeId: undefined })} />);

    await shown(STOCK);
    expect(fetchPlacePhoto).not.toHaveBeenCalled();
  });
});

describe('the cost of drawing the same place many times', () => {
  it('asks once for a place drawn on several cards at the same moment', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/one.jpg' });

    render(
      <>
        <PlaceThumbnail saved={saved({ id: 'a' })} />
        <PlaceThumbnail saved={saved({ id: 'b' })} />
        <PlaceThumbnail saved={saved({ id: 'c' })} />
      </>,
    );

    await waitFor(() => expect(screen.getAllByAltText('다고소님')).toHaveLength(3));
    // Three cards, one lookup: the concurrent misses collapse rather than
    // racing an empty cache. 「我們要盡量不要有多的呼叫量」.
    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
  });

  it('does not re-ask when the same place is drawn again later', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/one.jpg' });

    const first = render(<PlaceThumbnail saved={saved()} />);
    await shown('https://google.example/one.jpg');
    first.unmount();
    render(<PlaceThumbnail saved={saved()} />);
    await shown('https://google.example/one.jpg');

    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
  });
});

describe('when the place changes', () => {
  it('starts a fresh chain instead of staying failed', async () => {
    const view = render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })} />);
    await shown('https://stored.example/dead.jpg');
    await failToLoad();
    await shown(STOCK);

    // A different place, rendered into the same component instance.
    view.rerender(<PlaceThumbnail saved={saved({ placeName: '해목', placeId: 'g-haemok', placePhotoUrl: 'https://stored.example/other.jpg' })} />);

    await waitFor(() => expect((screen.getByAltText('해목') as HTMLImageElement).src).toBe('https://stored.example/other.jpg'));
  });

  it('drops an answer that arrives after the place has changed', async () => {
    // The lookup for the first place is still in the air when the component is
    // handed a second one. Its late answer belongs to a chain nobody is
    // walking, and must not overwrite what is on screen now.
    let release: (value: unknown) => void = () => {};
    fetchPlacePhoto.mockImplementation(() => new Promise(resolve => { release = resolve; }));

    const view = render(<PlaceThumbnail saved={saved({ placeId: 'g-slow', placeName: '慢' })} />);
    view.rerender(<PlaceThumbnail saved={saved({ placeId: 'g-fast', placeName: '快', placePhotoUrl: 'https://stored.example/fast.jpg' })} />);
    await waitFor(() => expect((screen.getByAltText('快') as HTMLImageElement).src).toBe('https://stored.example/fast.jpg'));

    await act(async () => { release({ imageUrl: 'https://late.example/slow.jpg' }); });

    expect((screen.getByAltText('快') as HTMLImageElement).src).toBe('https://stored.example/fast.jpg');
  });

  /*
    CGR-20261129-REVIEW-357, finding 1: comparing identity *text* is not a
    cancellation. A → B → A arrives back at the same string, so an answer from
    the first A would pass an identity check and overwrite the second A.
  */
  it('drops a stale answer even when the place changes away and back again', async () => {
    let release: (value: unknown) => void = () => {};
    fetchPlacePhoto.mockImplementation(() => new Promise(resolve => { release = resolve; }));

    const first = saved({ placeId: 'g-a', placeName: 'A', placePhotoUrl: 'https://stored.example/a.jpg' });
    const atA = () => screen.getByAltText('A') as HTMLImageElement;
    const view = render(<PlaceThumbnail saved={first} />);
    await waitFor(() => expect(atA().src).toBe('https://stored.example/a.jpg'));
    // A's stored photo fails, so A's walk is waiting on a lookup.
    await act(async () => { fireEvent.error(atA()); });

    view.rerender(<PlaceThumbnail saved={saved({ placeId: 'g-b', placeName: 'B', placePhotoUrl: 'https://stored.example/b.jpg' })} />);
    view.rerender(<PlaceThumbnail saved={first} />);
    // Back at A, a fresh walk: its stored photo has not failed for this walk.
    await waitFor(() => expect(atA().src).toBe('https://stored.example/a.jpg'));

    // Now the first A's lookup finally answers. Identity text says "A", so an
    // identity check would let it through and move a chain nobody is walking.
    await act(async () => { release({ imageUrl: 'https://google.example/a-stale.jpg' }); });

    expect(atA().src).toBe('https://stored.example/a.jpg');
  });

  it('writes nothing after the component is gone', async () => {
    let release: (value: unknown) => void = () => {};
    fetchPlacePhoto.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const view = render(<PlaceThumbnail saved={saved({ placeId: 'g-gone' })} />);
    view.unmount();
    await act(async () => { release({ imageUrl: 'https://google.example/too-late.jpg' }); });

    // React warns on a state write after unmount; the generation guard means
    // the write never happens, so there is nothing to warn about.
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('moves one step per failure even when the browser fires error twice', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/second.jpg' });
    fetchDestinationImage.mockResolvedValue({ imageUrl: 'https://free.example/third.jpg' });

    render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })} />);
    await shown('https://stored.example/dead.jpg');

    // Two error events for the same image, before either resolution lands.
    await act(async () => { fireEvent.error(photo()); fireEvent.error(photo()); });

    // The next candidate, not the one after it: progression stays monotonic
    // and no candidate is skipped or re-offered.
    await shown('https://google.example/second.jpg');
    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
    expect(fetchDestinationImage).not.toHaveBeenCalled();
  });

  it('retries when the same place is given a different stored URL', async () => {
    const view = render(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/dead.jpg' })} />);
    await shown('https://stored.example/dead.jpg');
    await failToLoad();
    await shown(STOCK);

    view.rerender(<PlaceThumbnail saved={saved({ placePhotoUrl: 'https://stored.example/replaced.jpg' })} />);

    await shown('https://stored.example/replaced.jpg');
  });
});

describe('what this repair must not do', () => {
  it('leaves the saved record exactly as it was', async () => {
    const record = saved({ placePhotoUrl: 'https://stored.example/dead.jpg' }) as unknown as Record<string, unknown>;
    const before = JSON.stringify(record);

    render(<PlaceThumbnail saved={record as never} />);
    await shown('https://stored.example/dead.jpg');
    await failToLoad();
    await shown(STOCK);

    // 「不要 erase old records」: a photo that stopped loading is not evidence
    // the record is wrong, and nothing here rewrites or stamps it.
    expect(JSON.stringify(record)).toBe(before);
  });
});
