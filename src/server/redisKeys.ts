// All Redis keys in one place (see MOO-VE-QUIETLY.md §7).
export const K = {
  leaderboard: (day: number) => `lb:day:${day}`,
  progress: (userId: string, day: number) => `progress:${userId}:${day}`,
  streak: (userId: string) => `streak:${userId}`,
  /** Golden cowbells a player took home (hash: day -> stage). Its length is their bell count. */
  bells: (userId: string) => `bells:${userId}`,
  /** Clover shop: `balance`, `earned` (all-time), and `own:{styleId}` = '1' for each style bought. */
  clover: (userId: string) => `clover:${userId}`,
  herdDay: (day: number) => `herd:day:${day}`,
  herdTotal: () => 'herd:total',
  usernames: () => 'usernames',
  shared: (userId: string, day: number) => `shared:${userId}:${day}`,
  /** Server-side stopwatch start for the player's current run of a stage. */
  run: (userId: string, day: number, stage: number) => `run:${userId}:${day}:${stage}`,
  /** Player farms: the farm itself (JSON), its board (zset: fewest moves), recent farms (zset: created ms). */
  farm: (id: string) => `farm:${id}`,
  farmBoard: (id: string) => `farm:${id}:board`,
  farmsRecent: () => 'farms:recent',
  /** Farms a player published on one UTC day (rate limit). */
  farmsBy: (userId: string, day: number) => `farms:by:${userId}:${day}`,
  /** Cached week's top farms (JSON, short expiry). */
  farmsTop: () => 'farms:top',
  /** The night's post id (made once per night by the daily task), and the lock while it's being made. */
  nightPost: (day: number) => `post:night:${day}`,
  nightPostLock: (day: number) => `post:night:${day}:lock`,
} as const;
