// All Redis keys in one place (see MOO-VE-QUIETLY.md §7).
export const K = {
  leaderboard: (day: number) => `lb:day:${day}`,
  progress: (userId: string, day: number) => `progress:${userId}:${day}`,
  streak: (userId: string) => `streak:${userId}`,
  herdDay: (day: number) => `herd:day:${day}`,
  herdTotal: () => 'herd:total',
  usernames: () => 'usernames',
  shared: (userId: string, day: number) => `shared:${userId}:${day}`,
} as const;
