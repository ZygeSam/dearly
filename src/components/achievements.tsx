"use client";
import ui from "./member-space.module.css";
import {
  Trophy,
  Heart,
  MessageCircleHeart,
  Users,
  Medal,
  LockKeyhole,
} from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage, request } from "@/lib/client";
import {
  rankForLevel,
  type ProgressionSummary,
} from "@/modules/gamification/public";

function goal(description: string) {
  const verbs: Record<string, string> = {
    Published: "Publish",
    Reached: "Reach",
    Submitted: "Submit",
    Maintained: "Maintain",
    Referred: "Refer",
  };
  return description.replace(/^\w+/, (w) => verbs[w] ?? w);
}
const trackLabels = {
  appreciation: "Appreciation",
  kindness: "Kindness",
  community: "Community",
};

export function Achievements({ enabled }: { enabled: boolean }) {
  const [data, setData] = useState<ProgressionSummary | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [ambassador, showCommunity] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void request<{ enrolled: boolean }>("/api/referrals", "GET")
      .then((r) => {
        if (active) showCommunity(r.enrolled);
      })
      .catch(() => {});
    request<ProgressionSummary>("/api/progression", "GET")
      .then((res) => {
        if (!active) return;
        setData(res);
        setError("");
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [enabled, tick]);

  if (!enabled) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-2xl font-semibold">Achievements</h1>
        <p className="mt-3 text-sm opacity-80">
          Progression is currently disabled in this environment.
        </p>
        <Link href="/dashboard" className="mt-6 inline-block underline">
          Back to My letters
        </Link>
      </main>
    );
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setTick((t) => t + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const badges =
    data?.badges.filter((b) => ambassador || b.track !== "community") ?? [];
  const challenges =
    data?.challenges.filter((c) => ambassador || c.track !== "community") ?? [];
  return (
    <main className={ui.desk} data-space="achievements">
      <header>
        <Trophy aria-hidden />
        <Link href="/dashboard">My letters</Link>
        <h1>Achievements</h1>
        <p>
          Who made your day a little easier? Tell them what they did and why it
          mattered. Even two sentences can stay with someone.
        </p>
        <Link className={ui.write} href="/create">
          Write a thank-you letter
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded border border-red-300 p-3 text-sm">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded border p-3 text-sm">
          {notice}
        </p>
      )}
      {!data && !error && <p className="text-sm opacity-75">Loading…</p>}

      {data && (
        <>
          <section className={ui.tracks} aria-label="Level progress">
            {data.tracks
              .filter((t) => ambassador || t.track !== "community")
              .map((t) => {
                const span = Math.max(1, t.nextLevelXp - t.currentLevelXp);
                const pct =
                  t.level >= 1000
                    ? 100
                    : Math.min(
                        100,
                        Math.round(
                          ((t.totalXp - t.currentLevelXp) / span) * 100,
                        ),
                      );
                const streak = data.streaks.find((s) => s.track === t.track);
                return (
                  <div key={t.track} className={ui.track}>
                    {t.track === "appreciation" ? (
                      <Heart />
                    ) : t.track === "kindness" ? (
                      <MessageCircleHeart />
                    ) : (
                      <Users />
                    )}
                    <b>
                      {trackLabels[t.track]} / Level {t.level}
                    </b>
                    <strong>{rankForLevel(t.level)}</strong>
                    <p>{t.totalXp.toLocaleString()} XP earned</p>
                    <progress
                      max={span}
                      value={
                        t.level >= 1000
                          ? span
                          : Math.max(0, t.totalXp - t.currentLevelXp)
                      }
                      aria-label={trackLabels[t.track] + " level progress"}
                    />
                    <b>
                      {t.level >= 1000
                        ? "Highest level reached"
                        : t.nextLevelXp -
                          t.totalXp +
                          " XP to level " +
                          (t.level + 1) +
                          " (" +
                          Math.min(99, pct) +
                          "%)"}
                    </b>
                    <p className="mt-3">
                      {t.track === "appreciation"
                        ? "Publish a letter about one small kindness you still remember."
                        : t.track === "kindness"
                          ? "Received a letter? Reply with the part that made you smile."
                          : "Invite someone who loves writing. Follow their progress in your ambassador centre."}
                    </p>
                    {streak && (
                      <p className="text-xs opacity-75">
                        Streak: {streak.currentStreak}d (best{" "}
                        {streak.longestStreak}d)
                      </p>
                    )}
                  </div>
                );
              })}
          </section>

          <section className="rounded-lg border p-6 space-y-3">
            <h2 className="text-lg font-medium">Challenges</h2>
            {!challenges.length && (
              <p>No active challenges. Your level progress is shown above.</p>
            )}
            <ul className="space-y-3 text-sm">
              {challenges.map((c) => {
                const ready = c.progress >= c.goalDays && !c.claimed;
                return (
                  <li
                    key={c.code}
                    className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-b-0"
                  >
                    <div>
                      <b>{c.name}</b>
                      <progress
                        value={c.progress}
                        max={c.goalDays}
                        aria-label={c.name}
                      />
                      <p className="opacity-75">
                        {c.description} · {Math.min(c.progress, c.goalDays)}/
                        {c.goalDays} days · +{c.xpReward} XP
                        {c.promoPointsReward > 0
                          ? ` + ${c.promoPointsReward} promo pt`
                          : ""}
                      </p>
                    </div>
                    {c.claimed ? (
                      <span className="text-xs uppercase opacity-70">
                        Claimed
                      </span>
                    ) : ready ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            await request("/api/progression", "POST", {
                              action: "claim_challenge",
                              code: c.code,
                            });
                            setNotice(`Claimed ${c.name}!`);
                          })
                        }
                        className="rounded border px-3 py-1.5 text-sm"
                      >
                        Claim reward
                      </button>
                    ) : (
                      <span className="text-xs opacity-60">
                        {c.goalDays - c.progress === 1
                          ? "1 more active day"
                          : c.goalDays - c.progress + " more active days"}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-lg border p-6 space-y-3">
            <h2 className="text-lg font-medium">
              Badges / {badges.filter((b) => b.unlockedAt).length} of{" "}
              {badges.length} earned
            </h2>
            {!badges.length && <p>No badges available yet.</p>}
            <ul className="grid gap-3 sm:grid-cols-2 text-sm">
              {badges.map((b) => (
                <li key={b.code} data-earned={!!b.unlockedAt}>
                  {b.unlockedAt ? (
                    <Medal className={ui.badge} />
                  ) : (
                    <LockKeyhole className={ui.badge} />
                  )}
                  <div className="flex items-center justify-between">
                    <strong>{b.name}</strong>
                    <span className="text-xs uppercase opacity-70">
                      {b.unlockedAt ? "Unlocked" : "To earn"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs opacity-75">
                    {b.unlockedAt ? b.description : goal(b.description)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
