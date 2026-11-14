/** Stopwatch format used everywhere: 0:42.3 (minutes, seconds, tenths). */
export function formatTime(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const m = Math.floor(tenths / 600);
  const sec = Math.floor((tenths % 600) / 10);
  return `${m}:${String(sec).padStart(2, '0')}.${tenths % 10}`;
}

/** Grace for network lag: a client may report up to this much less than the server measured. */
export const LAG_GRACE_MS = 1500;
/** No human (or the move animation) is faster than this per move. */
export const MIN_MS_PER_MOVE = 150;

/**
 * The official time for a run: never faster than the server's own stopwatch (minus a little lag
 * grace), never faster than humanly possible for this many moves, never slower than the server measured.
 */
export function officialTime(serverMs: number, clientMs: number | null, moves: number): number {
  const floor = Math.max(serverMs - LAG_GRACE_MS, moves * MIN_MS_PER_MOVE);
  return Math.round(Math.min(serverMs, Math.max(clientMs ?? serverMs, floor)));
}
