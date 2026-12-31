export type Arguments = Record<string, unknown>;
export interface Database {
  rpc<T>(operation: string, args: Arguments): Promise<T>;
}
export interface MigrationTarget {
  applied(version: string): Promise<boolean>;
  // Commit SQL and the version marker atomically.
  apply(version: string, sql: string): Promise<void>;
}
export async function migrateSchema(
  target: MigrationTarget,
  files: string[],
  read: (name: string) => Promise<string>,
) {
  const versions = new Set<string>();
  const ordered = files.filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  for (const file of ordered) {
    const version = file.split("_")[0];
    if (versions.has(version)) throw Error("Duplicate migration " + version);
    versions.add(version);
  }
  for (const file of ordered) {
    const version = file.split("_")[0];
    if (!(await target.applied(version)))
      await target.apply(version, await read(file));
  }
}
