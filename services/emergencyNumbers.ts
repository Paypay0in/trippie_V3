/**
 * 旅途安心 / Travel SOS — the emergency numbers, and the rule about showing them.
 *
 * Every other wrong value in this product costs a traveller inconvenience. A
 * wrong emergency number costs them the call. So this module's job is not
 * 「hold numbers」 — it is to decide what may become a tappable button, and to
 * say 尚未提供 for everything else.
 *
 * Founder decision TRAVEL-SOS-QB-SOURCES = C sets the eventual pipeline
 * (automated collection, automated cross-checking) and its own text forbids
 * publishing a number with no traceable official source. Decision R3 then set
 * the bar actually in force: ONE competent official source for the number it
 * owns — not two. Every row therefore carries the page it was read from and
 * the date it was read, and anything short of that is `unverified`.
 *
 * Seeding is a DATA change, not a code change: add rows, and the same rule
 * below decides what they are allowed to do.
 *
 * Independence, where it is claimed, is judged on the ISSUING BODY, not the
 * domain. Two sites can both be reprinting one ministry's page — one source
 * wearing two hats — and a domain comparison would pass it. Taiwan and Japan
 * both split naturally (police, fire/ambulance, coast guard), so each number
 * has an owner that publishes it.
 */
import { countryKey } from './countryIdentity';

/**
 * What the number is for.
 *
 * Not a police/ambulance pair: Japan's 118 is the coast guard, and 112 in much
 * of Europe is one number for everything. A two-slot model is wrong before the
 * first row is written.
 */
export type EmergencyPurpose =
  | 'police'
  | 'ambulance'
  | 'fire'
  | 'coastguard'
  | 'unified'
  | 'other';

/**
 * Why a row may or may not be dialled.
 *
 * `unverified` and `conflicted` are not errors — they are the honest states of
 * a dataset that refuses to guess, and they render as 尚未提供.
 */
export type EmergencyStatus = 'published' | 'unverified' | 'conflicted' | 'stale';

export interface EmergencyNumber {
  /** The country as the source wrote it; matched through `countryKey`. */
  country: string;
  /**
   * ISO code, recorded from the source rather than computed at runtime.
   *
   * Deliberately not derived from a display name here: the app already has one
   * answer to 「which country is this」 (`countryKey`) and a second derivation
   * is the defect shape this codebase keeps paying for.
   */
  countryCode?: string;
  purpose: EmergencyPurpose;
  /** As dialled inside the country. */
  number: string;
  /**
   * The form an official source states for dialling from abroad, if it states
   * one. A local short code may not route from a foreign SIM, and presenting
   * one as the other is a failure that only shows up in an emergency.
   */
  internationalNumber?: string;
  /** The authority that published the page. Independence is judged on this. */
  issuingBody: string;
  sourceUrl: string;
  sourceTitle: string;
  /** ISO date the page was actually read. */
  checkedAt: string;
  /** The other issuing bodies that stated the same number. */
  agreedBy?: string[];
  status: EmergencyStatus;
}

/**
 * Not a placeholder to be filled in casually: a row added here renders as a
 * number somebody may dial in an emergency. Each one below was read off the
 * stated page on the stated date, by the agency that owns that number.
 *
 * Taiwan — Founder instruction 2026-12-05 「要匯入」, on the evidence collected
 * under SOS-TW-EVIDENCE-20261204-001 and reported in CLB-20261204-378.
 *
 * 119 appears twice, as fire and as ambulance. That is not duplication: in
 * Taiwan one number answers both, and a traveller looking for 救護車 must find
 * it under 救護車. Collapsing them into one row would make the screen correct
 * only for whichever word the reader happened to think of first.
 *
 * 112 is carried and NOT published. The fire agency prints it beside 119 as the
 * mobile-network emergency code; the police page does not mention it, and
 * nothing read so far states what it reaches. A number whose destination we
 * cannot name does not become a button — it stays here as the record that we
 * saw it.
 */
export const EMERGENCY_NUMBERS: EmergencyNumber[] = [
  {
    country: '台灣',
    countryCode: 'TW',
    purpose: 'police',
    number: '110',
    issuingBody: '內政部警政署 (National Police Agency)',
    sourceUrl:
      'https://www.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=1048&serno=e3ad2889-4dee-41cf-aef8-9b9d26dc6950',
    sourceTitle: '內政部警政署 —「110報案」',
    checkedAt: '2026-12-04',
    status: 'published',
  },
  {
    country: '台灣',
    countryCode: 'TW',
    purpose: 'fire',
    number: '119',
    issuingBody: '內政部消防署 (National Fire Agency)',
    sourceUrl: 'https://www.nfa.gov.tw/',
    sourceTitle: '內政部消防署 首頁 —「119報案」',
    checkedAt: '2026-12-04',
    status: 'published',
  },
  {
    country: '台灣',
    countryCode: 'TW',
    purpose: 'ambulance',
    number: '119',
    issuingBody: '內政部消防署 (National Fire Agency)',
    sourceUrl: 'https://www.nfa.gov.tw/',
    sourceTitle: '內政部消防署 首頁 —「119報案」',
    checkedAt: '2026-12-04',
    status: 'published',
  },
  {
    country: '台灣',
    countryCode: 'TW',
    purpose: 'unified',
    number: '112',
    issuingBody: '內政部消防署 (National Fire Agency)',
    sourceUrl: 'https://www.nfa.gov.tw/',
    sourceTitle: '內政部消防署 首頁 —「119、112」',
    checkedAt: '2026-12-04',
    status: 'unverified',
  },
];

/** Every row held for a country, whatever its status. */
export const numbersForCountry = (
  country: string | undefined,
  dataset: EmergencyNumber[] = EMERGENCY_NUMBERS,
): EmergencyNumber[] => {
  const key = countryKey(country);
  if (!key) return [];
  return dataset.filter(entry => countryKey(entry.country) === key);
};

/**
 * The rows that may be rendered as something to dial.
 *
 * One home for this rule. The screen must never filter by status itself — a
 * second copy of this decision is a second answer, and the day they disagree
 * somebody dials a number nobody verified.
 */
export const dialableNumbers = (
  country: string | undefined,
  dataset: EmergencyNumber[] = EMERGENCY_NUMBERS,
): EmergencyNumber[] =>
  numbersForCountry(country, dataset).filter(entry => entry.status === 'published');

/** Why nothing is shown, so the screen can say it rather than render a blank. */
export type UnavailableReason = 'no_country' | 'no_data' | 'not_verified';

export const unavailableReason = (
  country: string | undefined,
  dataset: EmergencyNumber[] = EMERGENCY_NUMBERS,
): UnavailableReason | null => {
  if (!countryKey(country)) return 'no_country';
  if (dialableNumbers(country, dataset).length > 0) return null;
  return numbersForCountry(country, dataset).length === 0 ? 'no_data' : 'not_verified';
};
