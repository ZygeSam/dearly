export type JobStats = {
  expired: number;
  processed: number;
  rateBucketsRemoved: number;
  accountSessionsRemoved: number;
};
export function createLifecycleService(repo: {
  run(limit: number): Promise<JobStats>;
}) {
  return { run: (limit = 100) => repo.run(Math.min(500, Math.max(1, limit))) };
}
