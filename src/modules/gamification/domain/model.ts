export const gamificationTracks = [
  "appreciation",
  "kindness",
  "community",
] as const;

export type GamificationTrack = (typeof gamificationTracks)[number];

export type XpEventCode =
  | "complete_profile"
  | "create_first_letter"
  | "publish_letter"
  | "receive_verified_response"
  | "submit_thoughtful_response"
  | "challenge_7d"
  | "challenge_30d"
  | "group_appreciation"
  | "refer_activated"
  | "refer_paying";

export const rankBands = [
  { min: 1, max: 25, title: "Kindness Beginner" },
  { min: 26, max: 75, title: "Thoughtful Soul" },
  { min: 76, max: 150, title: "Appreciation Seeker" },
  { min: 151, max: 250, title: "Heart Giver" },
  { min: 251, max: 350, title: "Kindness Advocate" },
  { min: 351, max: 450, title: "Gratitude Champion" },
  { min: 451, max: 550, title: "Memory Maker" },
  { min: 551, max: 650, title: "Appreciation Ambassador" },
  { min: 651, max: 750, title: "Humanity Builder" },
  { min: 751, max: 850, title: "Legacy Keeper" },
  { min: 851, max: 950, title: "Eternal Inspirer" },
  { min: 951, max: 999, title: "Kindness Legend" },
  { min: 1000, max: 1000, title: "Appreciation Icon" },
] as const;

export function rankForLevel(level: number): string {
  const clamped = Math.max(1, Math.min(1000, Math.floor(level)));
  const band = rankBands.find((b) => clamped >= b.min && clamped <= b.max);
  return band?.title ?? rankBands[0].title;
}

/** Exact integer cumulative XP threshold matching SQL public.xp_for_level(int). */
export function xpForLevel(level: number): number {
  const l = Math.min(1000, Math.floor(level));
  if (l <= 1) return 0;
  const d = l - 1;
  return 20 * d + Math.floor((d * d) / 5);
}

/** Exact binary-search level matching SQL public.level_for_xp(bigint). */
export function levelForXp(xp: number): number {
  if (xp <= 0) return 1;
  let lo = 1;
  let hi = 1000;
  let ans = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (xpForLevel(mid) <= xp) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export type ProgressionSummary = {
  timezone: string;
  tracks: Array<{
    track: GamificationTrack;
    totalXp: number;
    level: number;
    currentLevelXp: number;
    nextLevelXp: number;
  }>;
  streaks: Array<{
    track: "appreciation" | "kindness";
    currentStreak: number;
    longestStreak: number;
    lastActiveDate: string | null;
    graceUsedOn: string | null;
  }>;
  badges: Array<{
    code: string;
    name: string;
    description: string;
    track: GamificationTrack | "overall";
    unlockedAt: string | null;
  }>;
  challenges: Array<{
    code: string;
    name: string;
    description: string;
    track: GamificationTrack;
    goalDays: number;
    xpReward: number;
    promoPointsReward: number;
    progress: number;
    claimed: boolean;
  }>;
  recentXp: Array<{
    id: string;
    track: GamificationTrack;
    eventCode: string;
    xpDelta: number;
    localDate: string;
    createdAt: string;
  }>;
};
