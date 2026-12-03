/**
 * @vitest-environment jsdom
 *
 * 「我目前有發現行程表上與收藏上的地點 圖片都沒了」 — the other half of it.
 *
 * The collection card was repaired first. The itinerary picker — the sheet
 * that fills a block of a day — was not: it read the stored photo URL and drew
 * an `<img>` with no `onError` and nothing behind it. A stored Google photo
 * link is signed and expires in minutes, so for every place saved before
 * today that row was a broken frame with four unused fallbacks sitting behind
 * a chain nobody walked.
 *
 * What is pinned here is that the picker shares the collection's chain rather
 * than keeping a shorter copy of it. The rule has been lost five times in this
 * project by being rebuilt one field at a time somewhere else, so the test
 * that matters is the one that fails when this screen stops asking.
 *
 * Offline by construction: both lookups are mocked, nothing is fetched, and a
 * load failure is produced the only way it can be in jsdom — by firing the
 * event the browser would fire.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlacePickerSheet from '../components/PlacePickerSheet';
import { clearSavedPlaceImageCache } from '../services/savedPlaceImageService';

const fetchPlacePhoto = vi.fn();
const fetchDestinationImage = vi.fn();

vi.mock('../services/placePhotoService', () => ({ fetchPlacePhoto: (...args: unknown[]) => fetchPlacePhoto(...args) }));
vi.mock('../services/destinationImageService', () => ({ fetchDestinationImage: (...args: unknown[]) => fetchDestinationImage(...args) }));

const STOCK = 'https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=500&q=80';
const DEAD = 'https://maps.googleapis.com/signed/expired.jpg';

const place = (over: Record<string, unknown> = {}) => ({
  id: 'group-1',
  placeName: '다고소님',
  placeId: 'g-dago',
  country: '韓國',
  city: '釜山',
  ...over,
});

const sheet = (places: ReturnType<typeof place>[]) => render(
  <PlacePickerSheet
    title="12:00–13:30・午餐"
    places={places}
    onPick={() => {}}
    onClose={() => {}}
  />,
);

const photo = (name = '다고소님') => screen.getByAltText(name) as HTMLImageElement;
const shown = async (url: string, name?: string) => { await waitFor(() => expect(photo(name).src).toBe(url)); };
/** What the browser does to a dead link, which jsdom will not do by itself. */
const failToLoad = async (name?: string) => { await act(async () => { fireEvent.error(photo(name)); }); };

beforeEach(() => {
  clearSavedPlaceImageCache();
  fetchPlacePhoto.mockReset();
  fetchDestinationImage.mockReset();
  fetchPlacePhoto.mockResolvedValue(null);
  fetchDestinationImage.mockResolvedValue(null);
});

afterEach(() => { cleanup(); });

describe('a picker row whose photo still works', () => {
  it('shows the stored URL and asks nobody anything', async () => {
    sheet([place({ photoUrl: 'https://stored.example/dago.jpg' })]);

    await shown('https://stored.example/dago.jpg');
    expect(fetchPlacePhoto).not.toHaveBeenCalled();
    expect(fetchDestinationImage).not.toHaveBeenCalled();
  });
});

describe('a picker row whose stored photo has expired', () => {
  it('advances to Google’s photo for the place rather than leaving a broken frame', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/fresh.jpg' });
    sheet([place({ photoUrl: DEAD })]);

    await shown(DEAD);
    await failToLoad();

    await shown('https://google.example/fresh.jpg');
    expect(fetchPlacePhoto).toHaveBeenCalledWith('g-dago');
  });

  it('searches on the name, then on the city, when Google has no photo for it', async () => {
    fetchDestinationImage.mockImplementation(async (query: string) =>
      (query === '釜山 韓國' ? { imageUrl: 'https://image.example/busan.jpg' } : null));
    sheet([place({ photoUrl: DEAD })]);

    await shown(DEAD);
    await failToLoad();

    await shown('https://image.example/busan.jpg');
    expect(fetchDestinationImage).toHaveBeenCalledWith('다고소님 釜山 韓國');
    expect(fetchDestinationImage).toHaveBeenCalledWith('釜山 韓國');
  });

  it('ends at the stock image, and then at a still placeholder — never a loop', async () => {
    sheet([place({ photoUrl: DEAD })]);

    await shown(DEAD);
    await failToLoad();
    await shown(STOCK);
    await failToLoad();

    await waitFor(() => expect(screen.queryByAltText('다고소님')).toBeNull());
    expect(screen.getByLabelText('다고소님')).toBeTruthy();
  });

  it('offers no candidate twice for the same place', async () => {
    /* Google answers with the same dead link the record already stored. */
    fetchPlacePhoto.mockResolvedValue({ imageUrl: DEAD });
    sheet([place({ photoUrl: DEAD })]);

    await shown(DEAD);
    await failToLoad();

    await shown(STOCK);
  });
});

describe('what the picker costs', () => {
  it('asks once for a place the day offers three times', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/fresh.jpg' });
    sheet([
      place({ id: 'g1', photoUrl: DEAD }),
      place({ id: 'g2', photoUrl: DEAD }),
      place({ id: 'g3', photoUrl: DEAD }),
    ]);

    await waitFor(() => expect(screen.getAllByAltText('다고소님')).toHaveLength(3));
    await act(async () => { screen.getAllByAltText('다고소님').forEach(img => fireEvent.error(img)); });

    await waitFor(() => {
      const shownUrls = (screen.getAllByAltText('다고소님') as HTMLImageElement[]).map(img => img.src);
      expect(shownUrls).toEqual(Array(3).fill('https://google.example/fresh.jpg'));
    });
    expect(fetchPlacePhoto).toHaveBeenCalledTimes(1);
  });
});

describe('a save with no photo and no place id', () => {
  it('still reaches a picture by searching on where it is', async () => {
    fetchDestinationImage.mockResolvedValue({ imageUrl: 'https://image.example/by-name.jpg' });
    sheet([place({ placeId: undefined })]);

    await shown('https://image.example/by-name.jpg');
    expect(fetchPlacePhoto).not.toHaveBeenCalled();
  });
});
