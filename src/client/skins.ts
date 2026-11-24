// Bessie's coats (cosmetic only: the rules never see them). Each one repaints the same Blockbench cow;
// her angry brows, big head and cowbell stay, so she's always the hero in the line.
// Two are free; the rest unlock with golden cowbells taken home (all-time, so spending bells on the
// streak never takes a coat away).
import { COW_LOOKS, type CowLook } from './actors/models';

export type SkinId = 'classic' | 'midnight' | 'strawberry' | 'jersey' | 'highland' | 'golden';
export type Skin = { id: SkinId; name: string; blurb: string; bells: number; body: number; spots: number | null; snout: number };

export const SKINS: readonly Skin[] = [
  { id: 'classic', name: 'Classic', blurb: 'Black and white. The original.', bells: 0, body: 0xf4f1ea, spots: 0x1d1d1f, snout: 0xf2a7b4 },
  { id: 'midnight', name: 'Midnight', blurb: 'Black with white patches. Built for sneaking.', bells: 0, body: 0x2a2628, spots: 0xf1ede4, snout: 0xd98f9e },
  { id: 'strawberry', name: 'Strawberry', blurb: 'Pink patches. Bold, for a stealth cow.', bells: 1, body: 0xf6efe9, spots: 0xe98aa0, snout: 0xf2a7b4 },
  { id: 'jersey', name: 'Jersey', blurb: 'Warm caramel, all over.', bells: 3, body: 0xc98d55, spots: 0x9a6236, snout: 0x3a2e2a },
  { id: 'highland', name: 'Highland', blurb: 'Ginger, and proud of it.', bells: 7, body: 0xc4622d, spots: 0x8e3f1a, snout: 0x6b4a3c },
  { id: 'golden', name: 'Golden', blurb: 'Cream and gold. Earned, never bought.', bells: 14, body: 0xf5e6bf, spots: 0xd9a520, snout: 0xf2b9a4 },
];

export const isSkinId = (v: unknown): v is SkinId => SKINS.some((s) => s.id === v);
export const skinById = (id: SkinId): Skin => SKINS.find((s) => s.id === id) ?? SKINS[0]!;

/** Bessie in a coat (keeps her brows, bell and big head). */
export function bessieLook(id: SkinId): CowLook {
  const s = skinById(id);
  const base = COW_LOOKS.Bessie ?? { body: s.body, spots: s.spots, snout: s.snout, angry: true, bell: true };
  return { ...base, body: s.body, spots: s.spots, snout: s.snout };
}

/** CSS colour for swatches. */
export const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
