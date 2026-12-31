export function createAuditService(
  repo: { record(event: string, properties: object): Promise<unknown> },
  enabled: () => boolean,
) {
  return {
    async record(event: string, properties: object) {
      if (enabled()) await repo.record(event, properties);
    },
  };
}
