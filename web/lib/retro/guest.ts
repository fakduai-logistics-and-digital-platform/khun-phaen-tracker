const STORAGE_KEY = "kp-retro-guest";
let memoryId: string | null = null;

/**
 * A random id this browser keeps so a guest can edit their own cards and keep their votes.
 * It never leaves the retro API and is only ever hashed together with the retro id on the server.
 * Without storage (private mode), it lasts until the page is closed.
 */
export function guestId() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return saved;
    const created = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    memoryId ??= crypto.randomUUID();
    return memoryId;
  }
}
