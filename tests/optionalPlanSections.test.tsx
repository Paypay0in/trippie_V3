/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import OptionalPlanSections from '../components/OptionalPlanSections';

/*
  The two rows a domestic train trip used to carry.

  「我在自己國家旅行 沒有勾選航班 那就不用出現 或是要給用戶選項：隱藏此欄位」,
  then 「租車也是」. What that asks for is nothing drawn per section — and what
  it must not cost is the ability to enter a flight later, because 松山→澎湖 is
  a domestic flight.

  These assert the behaviour of the entry, not its wording: that an unneeded
  section is invisible until asked for, that asking for it produces the real
  form, and that the entry retires itself once there is nothing left to offer.
*/
describe('OptionalPlanSections', () => {
  // No global auto-cleanup in this project: a left-over mount makes the next
  // getByTestId ambiguous rather than failing honestly.
  afterEach(cleanup);

  const flights = { key: 'flights', label: '航班資訊', node: <div>FLIGHT FORM</div> };
  const rental = { key: 'rental', label: '租車資訊', node: <div>RENTAL FORM</div> };

  it('draws nothing at all when the trip left nothing out', () => {
    const { container } = render(<OptionalPlanSections sections={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('offers one entry for two unneeded sections, and neither form', () => {
    render(<OptionalPlanSections sections={[flights, rental]} />);

    expect(screen.getByTestId('optional-plan-entry')).toBeTruthy();
    expect(screen.queryByText('FLIGHT FORM')).toBeNull();
    expect(screen.queryByText('RENTAL FORM')).toBeNull();
    // The retired stubs: no 還是要填… row is drawn for either section.
    expect(screen.queryByTestId('flights-section-disclosure')).toBeNull();
    expect(screen.queryByTestId('rental-section-disclosure')).toBeNull();
  });

  it('opens the real form the traveller picks, and only that one', () => {
    render(<OptionalPlanSections sections={[flights, rental]} />);

    fireEvent.click(screen.getByTestId('optional-plan-entry'));
    fireEvent.click(screen.getByTestId('optional-plan-add-flights'));

    expect(screen.getByText('FLIGHT FORM')).toBeTruthy();
    expect(screen.queryByText('RENTAL FORM')).toBeNull();
  });

  it('still offers what is left, then stops offering anything', () => {
    render(<OptionalPlanSections sections={[flights, rental]} />);

    fireEvent.click(screen.getByTestId('optional-plan-entry'));
    fireEvent.click(screen.getByTestId('optional-plan-add-flights'));

    fireEvent.click(screen.getByTestId('optional-plan-entry'));
    expect(screen.queryByTestId('optional-plan-add-flights')).toBeNull();
    fireEvent.click(screen.getByTestId('optional-plan-add-rental'));

    expect(screen.getByText('FLIGHT FORM')).toBeTruthy();
    expect(screen.getByText('RENTAL FORM')).toBeTruthy();
    expect(screen.queryByTestId('optional-plan-entry')).toBeNull();
  });

  /*
    Nothing is persisted. The Founder's option B was a stored 「隱藏此欄位」 flag
    per trip; this is option A, so a fresh mount must start closed again rather
    than read a preference that does not exist.
  */
  it('keeps the opened state per mount, storing nothing', () => {
    const first = render(<OptionalPlanSections sections={[flights]} />);
    fireEvent.click(screen.getByTestId('optional-plan-entry'));
    fireEvent.click(screen.getByTestId('optional-plan-add-flights'));
    expect(screen.getByText('FLIGHT FORM')).toBeTruthy();
    first.unmount();

    render(<OptionalPlanSections sections={[flights]} />);
    expect(screen.queryByText('FLIGHT FORM')).toBeNull();
    expect(screen.getByTestId('optional-plan-entry')).toBeTruthy();
  });
});
