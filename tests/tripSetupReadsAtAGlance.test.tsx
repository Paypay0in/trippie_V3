/**
 * @vitest-environment jsdom
 *
 * 「介面優化成這樣」 — a mockup of 建立新旅程, handed over 2026-12-06 with the
 * screen beside it.
 *
 * What a mockup cannot be checked against is how it looks; jsdom resolves no
 * CSS and lays nothing out, so every class in it is a string. What it can be
 * checked against is the things the mockup added that are not styling: a
 * length the traveller did not have to work out, a chosen state that does not
 * move the word it marks, and a promise made only where it is true.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import CreateEditTripScreen from '../components/CreateEditTripScreen';

const renderScreen = (props: Record<string, unknown> = {}) =>
  render(
    <CreateEditTripScreen
      mode="create"
      initialDestination=""
      initialStartDate="2026-12-07"
      initialEndDate="2026-12-15"
      initialCurrency="TWD"
      initialCompanions={[]}
      friends={[]}
      onBack={vi.fn()}
      onSubmit={vi.fn()}
      {...props}
    />,
  );

afterEach(cleanup);

describe('旅程長度直接講出來', () => {
  it('兩個日期都在時，說共幾天幾夜', () => {
    renderScreen();
    expect(screen.getByTestId('trip-duration-summary').textContent).toContain('共 9 天 8 夜');
  });

  /*
    The same subtraction the rest of the app uses. 12/07–12/15 is nine days and
    eight nights; a second implementation here is how two screens come to give
    a trip two different lengths.
  */
  it('天數比夜數多一，跟 app 其他地方同一個算法', () => {
    renderScreen({ initialStartDate: '2026-10-02', initialEndDate: '2026-10-07' });
    expect(screen.getByTestId('trip-duration-summary').textContent).toContain('共 6 天 5 夜');
  });

  it('只填了一個日期就不說長度', () => {
    renderScreen({ initialEndDate: '' });
    expect(screen.queryByTestId('trip-duration-summary')).toBeNull();
  });

  /* A negative range is an error, not a trip of minus two days. */
  it('日期顛倒時不說長度，只說錯在哪', () => {
    renderScreen({ initialStartDate: '2026-12-15', initialEndDate: '2026-12-07' });
    expect(screen.queryByTestId('trip-duration-summary')).toBeNull();
    expect(screen.getByText('結束日期不能早於開始日期。')).toBeTruthy();
  });
});

describe('選起來的狀態不會把字推開', () => {
  /*
    The tick used to be a character appended to the label, so choosing a mode
    changed the width of the thing under the finger and the row reflowed.
  */
  it('交通方式選起來之後，標籤文字一字不變', () => {
    renderScreen();
    const transit = screen.getByTestId('trip-transport-transit');
    expect(transit.textContent).toBe('大眾運輸');

    fireEvent.click(transit);

    expect(screen.getByTestId('trip-transport-transit').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('trip-transport-transit').textContent).toBe('大眾運輸');
  });

  it('可以同時選好幾種', () => {
    renderScreen();
    fireEvent.click(screen.getByTestId('trip-transport-transit'));
    fireEvent.click(screen.getByTestId('trip-transport-train'));

    expect(screen.getByTestId('trip-transport-transit').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('trip-transport-train').getAttribute('aria-pressed')).toBe('true');
  });

  it('沒選的時候兩張國內／國外卡都不是選取狀態', () => {
    renderScreen();
    expect(screen.getByTestId('trip-scope-domestic').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('trip-scope-international').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('建立後可以…這張卡', () => {
  it('建立旅程時出現，三件事都是現在就有的畫面', () => {
    renderScreen();
    const card = screen.getByTestId('trip-setup-afterwards');
    expect(card.textContent).toContain('規劃每日行程');
    expect(card.textContent).toContain('記錄旅費分帳');
    expect(card.textContent).toContain('與旅伴協作');
  });

  /* Editing a trip is not a first encounter with the product. */
  it('編輯既有旅程時不出現', () => {
    renderScreen({ mode: 'edit', initialDestination: '韓國' });
    expect(screen.queryByTestId('trip-setup-afterwards')).toBeNull();
  });
});

describe('改版沒有弄丟功能', () => {
  it('填完還是送得出去，而且帶著選好的交通方式', () => {
    const onSubmit = vi.fn();
    renderScreen({ onSubmit });

    fireEvent.change(screen.getByLabelText('開始日期'), { target: { value: '2026-12-08' } });
    fireEvent.click(screen.getByTestId('trip-transport-train'));
    fireEvent.change(screen.getByPlaceholderText('例如：30,000'), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: /建立旅程/ }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      startDate: '2026-12-08',
      endDate: '2026-12-15',
      currency: 'TWD',
      budget: 30000,
      tripTransport: ['train'],
    }));
  });
});
