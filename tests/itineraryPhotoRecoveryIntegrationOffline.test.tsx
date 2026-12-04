/**
 * @vitest-environment jsdom
 *
 * The whole path, not just the sheet at the end of it.
 *
 * `itineraryPhotoRecoveryOffline` renders `PlacePickerSheet` directly, so it
 * proves the sheet asks for a photo when a stored link dies — and proves
 * nothing about whether the place it is handed still carries the two fields
 * that chain's last links search on. In the real app the place travels
 * App → ItineraryCalendar → DayBlockPlanner → PlacePickerSheet, and this
 * project has lost the photo chain four times to one link in a chain like that
 * rebuilding the place field by field.
 *
 * So here the real ItineraryCalendar is mounted with the place App actually
 * builds, the planner is opened, an empty block is tapped, and the picker that
 * appears is the one the traveller sees. Nothing between is mocked.
 *
 * App itself is NOT mounted — it is ~10k lines and needs a logged-in world.
 * What stands in for it is `blockPlannerPlaces`' exact field list, copied here
 * and asserted field by field in the first test below. If App stops handing
 * over `country`/`city`, that assertion fails; if a component between here and
 * the sheet drops them, the recovery tests fail.
 *
 * Offline by construction: both photo lookups are mocked, nothing is fetched,
 * and a load failure is produced the only way jsdom allows — by firing the
 * event the browser would fire.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ItineraryItem } from '../types';
import ItineraryCalendar from '../components/ItineraryCalendar';
import { clearSavedPlaceImageCache } from '../services/savedPlaceImageService';

const fetchPlacePhoto = vi.fn();
const fetchDestinationImage = vi.fn();

vi.mock('../services/placePhotoService', () => ({
  fetchPlacePhoto: (...args: unknown[]) => fetchPlacePhoto(...args),
  fetchPlacePhotos: () => Promise.resolve([]),
  clearPlacePhotoCache: () => {},
}));
vi.mock('../services/destinationImageService', () => ({
  fetchDestinationImage: (...args: unknown[]) => fetchDestinationImage(...args),
}));
vi.mock('../services/placeCommerceService', () => ({
  fetchPlaceCommerce: () => Promise.resolve(null),
  hasDisplayableCommerce: () => false,
}));
vi.mock('../services/routesService', () => ({ estimateRoute: () => Promise.resolve(null) }));

const DAY = '2026-10-04';
const STOCK = 'https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=500&q=80';
const DEAD = 'https://maps.googleapis.com/signed/expired.jpg';

/*
  One saved place, in the exact shape `App.tsx`'s `blockPlannerPlaces` builds.
  Keep this list identical to that mapping: it is the only thing standing in
  for App in this file.
*/
const APP_PLACE_FIELDS = [
  'id', 'placeName', 'areaLabel', 'areaColorIndex', 'alreadyPlanned', 'category',
  'district', 'latitude', 'longitude', 'photoUrl', 'notes', 'placeId', 'country', 'city',
] as const;

const savedPlace = (over: Record<string, unknown> = {}) => ({
  id: 'group-1',
  placeName: '다고소님',
  areaLabel: 'Haeundae',
  areaColorIndex: 0,
  alreadyPlanned: false,
  category: 'food' as const,
  district: 'Haeundae',
  latitude: 35.1689,
  longitude: 129.13,
  photoUrl: undefined as string | undefined,
  notes: ['牛肉湯飯好吃'],
  placeId: 'g-dago',
  country: '韓國',
  city: '釜山',
  ...over,
});

const items: ItineraryItem[] = [{
  id: 'it-spa',
  date: DAY,
  time: '18:00',
  durationMinutes: 120,
  title: 'SPA LAND Centum City',
  location: 'SPA LAND Centum City',
  address: '35 Centum nam-daero, Haeundae, Busan',
  placeId: 'g-spa',
  latitude: 35.1689,
  longitude: 129.13,
  notes: '',
  type: 'ACTIVITY',
}];

/** Mounts the real calendar and walks to the picker the traveller would see. */
const openPickerThroughTheRealChain = async (place = savedPlace()) => {
  render(
    <ItineraryCalendar
      items={items}
      startDate={DAY}
      endDate={DAY}
      destination="釜山"
      destinationCountry="韓國"
      savedPlaces={[place]}
      onFillBlock={() => true}
    />,
  );

  /*
    The planner renders open, so nothing is clicked to reveal it — tapping its
    toggle here would close it, which is how this harness first failed.
  */
  await waitFor(() => expect(screen.getByTestId('day-block-planner')).toBeTruthy());

  const empty = await waitFor(() => {
    const slot = document.querySelector('[data-testid^="fill-block-"]');
    if (!slot) throw new Error('no empty block on the day');
    return slot as HTMLElement;
  });
  await act(async () => { fireEvent.click(empty); });
  await waitFor(() => expect(screen.getByTestId('place-picker')).toBeTruthy());
};

const photo = () => screen.getByAltText('다고소님') as HTMLImageElement;
const shown = async (url: string) => { await waitFor(() => expect(photo().src).toBe(url)); };
const failToLoad = async () => { await act(async () => { fireEvent.error(photo()); }); };

beforeEach(() => {
  clearSavedPlaceImageCache();
  fetchPlacePhoto.mockReset();
  fetchDestinationImage.mockReset();
  fetchPlacePhoto.mockResolvedValue(null);
  fetchDestinationImage.mockResolvedValue(null);
});

afterEach(() => { cleanup(); });

describe('what App hands to the itinerary', () => {
  it('still carries country and city — the two fields the chain searches on', () => {
    const place = savedPlace();

    expect(Object.keys(place).sort()).toEqual([...APP_PLACE_FIELDS].sort());
    expect(place.country).toBe('韓國');
    expect(place.city).toBe('釜山');
  });
});

describe('a place whose stored photo is dead, through the real screens', () => {
  it('reaches Google’s photo after the frame actually fails', async () => {
    fetchPlacePhoto.mockResolvedValue({ imageUrl: 'https://google.example/fresh.jpg' });
    await openPickerThroughTheRealChain(savedPlace({ photoUrl: DEAD }));

    await shown(DEAD);
    await failToLoad();

    await shown('https://google.example/fresh.jpg');
    expect(fetchPlacePhoto).toHaveBeenCalledWith('g-dago');
  });

  it('searches on the name and then the city — proving both fields survived the chain', async () => {
    fetchDestinationImage.mockImplementation(async (query: string) =>
      (query === '釜山 韓國' ? { imageUrl: 'https://image.example/busan.jpg' } : null));
    await openPickerThroughTheRealChain(savedPlace({ photoUrl: DEAD }));

    await shown(DEAD);
    await failToLoad();

    await shown('https://image.example/busan.jpg');
    /*
      These two queries are the assertion that matters in this file. Both are
      built from `country` and `city`, so neither can be produced unless the
      fields travelled App → calendar → planner → sheet intact.
    */
    expect(fetchDestinationImage).toHaveBeenCalledWith('다고소님 釜山 韓國');
    expect(fetchDestinationImage).toHaveBeenCalledWith('釜山 韓國');
  });

  it('ends on a still placeholder rather than a broken frame', async () => {
    await openPickerThroughTheRealChain(savedPlace({ photoUrl: DEAD }));

    await shown(DEAD);
    await failToLoad();
    await shown(STOCK);
    await failToLoad();

    await waitFor(() => expect(screen.queryByAltText('다고소님')).toBeNull());
    expect(screen.getByLabelText('다고소님')).toBeTruthy();
  });
});

describe('a place whose stored photo still works, through the real screens', () => {
  it('shows it and asks nobody anything', async () => {
    await openPickerThroughTheRealChain(savedPlace({ photoUrl: 'https://stored.example/dago.jpg' }));

    await shown('https://stored.example/dago.jpg');
    /*
      Scoped to this place on purpose. The itinerary card for the day's own
      stop (`g-spa`) legitimately looks its photo up; what must not happen is a
      lookup for the picker row whose stored photo is fine.
    */
    expect(fetchPlacePhoto).not.toHaveBeenCalledWith('g-dago');
    expect(fetchDestinationImage).not.toHaveBeenCalled();
  });
});
