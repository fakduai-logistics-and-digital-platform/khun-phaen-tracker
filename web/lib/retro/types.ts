export const RETRO_COLORS = ["blue", "green", "red", "purple", "amber", "slate"] as const;
export type RetroColor = (typeof RETRO_COLORS)[number];

export type RetroColumn = { id?: string; title: string; color: RetroColor };

export type RetroStatus = "open" | "closed";

/** Facilitator switches; the server enforces each one. */
export type RetroSettings = {
  hide_cards: boolean;
  disable_voting: boolean;
  hide_vote_count: boolean;
  one_vote_per_card: boolean;
  allow_cards: boolean;
  allow_move: boolean;
  show_dates: boolean;
  allow_guests: boolean;
  allow_comments: boolean;
};

/** Shared countdown: running when `ends_at_ms` is set, paused when `remaining_ms` is set. */
export type RetroTimer = { ends_at_ms: number | null; remaining_ms: number | null; duration_ms: number } | null;

export type Retro = {
  id: string;
  title: string;
  columns: Required<RetroColumn>[];
  max_votes: number;
  status: RetroStatus;
  host_id: string;
  host_name: string;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  /** Secret part of the share link; members get it, guests never see it echoed back. */
  share_key?: string;
  settings?: RetroSettings;
  timer?: RetroTimer;
  card_count?: number;
  vote_count?: number;
};

/** A card as the server shows it: never who wrote it or who voted, only whether it is yours.
 * `text` is null while the host hides other people's cards; `votes` is null while counts are hidden. */
/** Comments are anonymous too: only whether each one is yours. */
export type RetroComment = { id: string; text: string; mine: boolean; created_at: string };

export type RetroCard = {
  id: string;
  column_id: string;
  text: string | null;
  hidden: boolean;
  votes: number | null;
  my_votes: number;
  mine: boolean;
  /** How many cards were merged into this one. */
  merged: number;
  /** Empty while the card is hidden. */
  comments: RetroComment[];
  created_at: string;
  updated_at: string;
};

export type RetroBoard = Retro & {
  cards: RetroCard[];
  my_votes_used: number;
  can_manage: boolean;
  settings: RetroSettings;
  timer: RetroTimer;
  /** Server clock when the board was read, to correct for local clock drift in the timer. */
  server_now: number;
};

/** The team's usual retro columns, from their EasyRetro board. */
export const DEFAULT_COLUMNS: RetroColumn[] = [
  { title: "SixSeven", color: "blue" },
  { title: "Went Well", color: "green" },
  { title: "To Improve", color: "red" },
  { title: "Action Items", color: "purple" },
];

/** Tinted card colors per column (DESIGN.md keeps saturated fills for small accents), in both themes. */
export const COLOR_CLASS: Record<RetroColor, { card: string; dot: string }> = {
  blue: { card: "border-blue-500/30 border-s-blue-500 bg-blue-500/10", dot: "bg-blue-500" },
  green: { card: "border-emerald-500/30 border-s-emerald-500 bg-emerald-500/10", dot: "bg-emerald-500" },
  red: { card: "border-rose-500/30 border-s-rose-500 bg-rose-500/10", dot: "bg-rose-500" },
  purple: { card: "border-purple-500/30 border-s-purple-500 bg-purple-500/10", dot: "bg-purple-500" },
  amber: { card: "border-amber-500/30 border-s-amber-500 bg-amber-500/10", dot: "bg-amber-500" },
  slate: { card: "border-slate-500/30 border-s-slate-500 bg-slate-500/10", dot: "bg-slate-500" },
};

export function colorOf(color: string): (typeof COLOR_CLASS)[RetroColor] {
  return COLOR_CLASS[(RETRO_COLORS as readonly string[]).includes(color) ? (color as RetroColor) : "slate"];
}
