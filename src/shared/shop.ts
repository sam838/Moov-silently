// The clover shop: things Bessie wears, bought with clover earned by playing. Looks only.
// Shared so the server checks prices and the client shows the same catalogue.

/** Clover earned per stage, per night, once each (server-verified by replaying the moves). */
export const CLOVER: Readonly<{ clear: number; threeStars: number; bell: number }> = { clear: 2, threeStars: 1, bell: 5 };

export type StyleId = 'strawhat' | 'flowers' | 'shades' | 'boppers' | 'snorkel' | 'crown';
export type Style = { id: StyleId; name: string; price: number; blurb: string };

export const STYLES: readonly Style[] = [
  { id: 'strawhat', name: 'Straw hat', price: 15, blurb: 'Borrowed from the farmer. He has not noticed.' },
  { id: 'flowers', name: 'Flower crown', price: 20, blurb: 'Picked on the way out. Quietly.' },
  { id: 'shades', name: 'Shades', price: 25, blurb: 'Lanterns are very bright.' },
  { id: 'boppers', name: 'Moon boppers', price: 35, blurb: 'For blending in with the locals.' },
  { id: 'snorkel', name: 'Snorkel', price: 35, blurb: 'Swims are long out at sea.' },
  { id: 'crown', name: 'Tiny crown', price: 60, blurb: 'Queen of the herd.' },
];

export const isStyleId = (v: unknown): v is StyleId => STYLES.some((s) => s.id === v);
export const styleById = (id: StyleId): Style | undefined => STYLES.find((s) => s.id === id);

/** Clover for one stage result, given what was already earned on it tonight. */
export function cloverFor(
  before: { cleared: boolean; threeStars: boolean; bell: boolean },
  after: { cleared: boolean; threeStars: boolean; bell: boolean }
): number {
  let n = 0;
  if (after.cleared && !before.cleared) n += CLOVER.clear;
  if (after.threeStars && !before.threeStars) n += CLOVER.threeStars;
  if (after.bell && !before.bell) n += CLOVER.bell;
  return n;
}
