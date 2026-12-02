import type { RetroCard } from "./types";

export const SORT_MODES = ["order", "date", "votes", "random"] as const;
export type SortMode = (typeof SORT_MODES)[number];

/** Small string hash so "random" order stays put across refreshes until the seed changes. */
function scramble(seed: number, id: string) {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Cards matching `query`, in the chosen order. "order" is the order they were written, oldest first. */
export function arrangeCards(cards: RetroCard[], mode: SortMode, query: string, seed: number) {
  const q = query.trim().toLowerCase();
  const list = q ? cards.filter((card) => card.text?.toLowerCase().includes(q)) : [...cards];
  switch (mode) {
    case "date":
      return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    case "votes":
      return list.sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0) || a.created_at.localeCompare(b.created_at));
    case "random":
      return list.sort((a, b) => scramble(seed, a.id) - scramble(seed, b.id));
    default:
      return list.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
}
