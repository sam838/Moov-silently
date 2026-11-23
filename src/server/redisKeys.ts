// All Redis keys in one place (see MOO-VE-QUIETLY.md §7).
export const K = {
  leaderboard: (day: number) => `lb:day:${day}`,
  progress: (userId: string, day: number) => `progress:${userId}:${day}`,
  streak: (userId: string) => `streak:${userId}`,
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
} as const;
