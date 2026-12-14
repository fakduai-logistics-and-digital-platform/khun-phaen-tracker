"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api/apis";
import { discordActivityProof, inDiscord } from "@/lib/discord/activity";
import type { Retro, RetroBoard, RetroCard, RetroColumn } from "./types";
import { guestId } from "./guest";
import { useRetroSocket } from "./use-retro-socket";

type LoadState = "loading" | "ready" | "missing" | "denied" | "error";

async function readJson(res: Response) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

/** Throws the server's message so callers can show it; the UI only reports, it never decides. */
async function send(request: Promise<Response>) {
  const res = await request;
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function report(error: unknown) {
  toast.error(error instanceof Error ? error.message : String(error));
}

/** Every retro in the system, newest first, refreshed when any retro changes. */
export function useRetroList() {
  const [retros, setRetros] = useState<Retro[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<LoadState>("loading");
  const pageRef = useRef(page);
  pageRef.current = page;

  const load = useCallback(async () => {
    const res = await api.retros.list(pageRef.current);
    const data = await readJson(res);
    if (!res.ok) return setState("error");
    setRetros(data.data ?? []);
    setTotal(Number(data.total) || 0);
    setState("ready");
  }, []);

  useEffect(() => {
    void load();
  }, [load, page]);

  useRetroSocket(() => void load());

  async function create(input: { title: string; columns: RetroColumn[]; max_votes: number }) {
    try {
      const activity = inDiscord ? await discordActivityProof() : undefined;
      return (await send(api.retros.create({ ...input, discord_activity: activity }))) as Retro;
    } catch (error) {
      report(error);
      return null;
    }
  }

  return { retros, total, page, setPage, state, create };
}

/** Who is looking at a board: a signed-in member, or a guest who has the share link. */
export type RetroAccess = { mode: "member" } | { mode: "guest"; key: string };

const GUEST_POLL_MS = 4000;

/**
 * One live board. Every change refetches the anonymised board instead of trusting event payloads.
 * Members get pushes from the shared retro socket; guests have no session for it, so they poll
 * while the tab is visible.
 */
export function useRetroBoard(retroId: string, access: RetroAccess) {
  const [board, setBoard] = useState<RetroBoard | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const guestKey = access.mode === "guest" ? access.key : null;

  const call = useCallback(
    (path: string, method: string, body?: unknown, member?: () => Promise<Response>) =>
      guestKey === null ? member!() : api.retros.guest(retroId, guestKey, guestId(), path, method, body),
    [retroId, guestKey],
  );

  const load = useCallback(async () => {
    const res = await call("", "GET", undefined, () => api.retros.get(retroId));
    const data = await readJson(res);
    if (res.status === 404) return setState("missing");
    if (res.status === 403) return setState("denied");
    if (!res.ok) return setState("error");
    setBoard(data as RetroBoard);
    setState("ready");
  }, [call, retroId]);

  useEffect(() => {
    setState("loading");
    void load();
  }, [load]);

  useRetroSocket(
    (event) => {
      if (event.action === "refresh" || event.id === retroId) void load();
    },
    guestKey === null,
  );

  useEffect(() => {
    if (guestKey === null) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, GUEST_POLL_MS);
    return () => clearInterval(id);
  }, [guestKey, load]);

  const run = useCallback(
    async (request: () => Promise<Response>) => {
      try {
        const data = await send(request());
        await load();
        return data;
      } catch (error) {
        report(error);
        await load();
        return null;
      }
    },
    [load],
  );

  const actions = {
    addCard: (column_id: string, text: string) =>
      run(() => call("/cards", "POST", { column_id, text }, () => api.retros.addCard(retroId, { column_id, text }))),
    editCard: (card: RetroCard, patch: { text?: string; column_id?: string }) =>
      run(() => call(`/cards/${card.id}`, "PATCH", patch, () => api.retros.updateCard(retroId, card.id, patch))),
    deleteCard: (card: RetroCard) =>
      run(() => call(`/cards/${card.id}`, "DELETE", undefined, () => api.retros.deleteCard(retroId, card.id))),
    vote: (card: RetroCard, delta: 1 | -1) =>
      run(() => call(`/cards/${card.id}/vote`, "POST", { delta }, () => api.retros.vote(retroId, card.id, delta))),
    mergeCard: (card: RetroCard, into: RetroCard) =>
      run(() =>
        call(`/cards/${card.id}/merge`, "POST", { into: into.id }, () =>
          api.retros._send(`/${retroId}/cards/${card.id}/merge`, "POST", { into: into.id }),
        ),
      ),
    addComment: (card: RetroCard, text: string) =>
      run(() =>
        call(`/cards/${card.id}/comments`, "POST", { text }, () =>
          api.retros._send(`/${retroId}/cards/${card.id}/comments`, "POST", { text }),
        ),
      ),
    deleteComment: (card: RetroCard, commentId: string) =>
      run(() =>
        call(`/cards/${card.id}/comments/${commentId}`, "DELETE", undefined, () =>
          api.retros._send(`/${retroId}/cards/${card.id}/comments/${commentId}`, "DELETE"),
        ),
      ),
    update: (patch: Record<string, unknown>) => run(() => api.retros.update(retroId, patch)),
    remove: () => run(() => api.retros.remove(retroId)),
  };

  return { board, state, actions };
}
