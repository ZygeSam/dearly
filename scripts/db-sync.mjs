import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, cpSync } from "node:fs";
import { resolve } from "node:path";
const ref = "razfpardhpnadgpcirzr";
const apply = process.argv.includes("--apply");
const read = (p) => readFileSync(p, "utf8").trim();
if (read("supabase/.temp/project-ref") !== ref)
  throw Error("Unexpected linked project");
const files = readdirSync("supabase/migrations")
  .filter((s) => /^\d+_.+\.sql$/.test(s))
  .sort();
function cli(...args) {
  args.push("--agent", "yes");
  const options = {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 8 * 1024 * 1024,
  };
  const data = process.env.DEARLY_CLI_JS
    ? execFileSync(
        process.execPath,
        [process.env.DEARLY_CLI_JS, ...args],
        options,
      )
    : execFileSync(
        process.execPath,
        [
          resolve(process.env.npm_execpath, "../npx-cli.js"),
          "--yes",
          "supabase@3.8.0",
          ...args,
        ],
        options,
      );
  return JSON.parse(data);
}
function pending() {
  const rows = cli(
    "db",
    "query",
    "--remote=" + ref,
    "--read-only",
    "select version from supabase_migrations.schema_migrations order by version",
  ).rows;
  if (
    !Array.isArray(rows) ||
    rows.some((row, i) => row.version !== files[i]?.split("_")[0])
  )
    throw Error(
      "Unexpected migration history. Resolve divergence before pushing.",
    );
  return files.slice(rows.length);
}
const todo = pending();
if (todo.length && !apply)
  throw Error("Pending hosted migrations: " + todo.join(", "));
const root = ".dearly-data/db";
if (apply) {
  if (existsSync(root))
    cpSync(root, root + "-backup-" + Date.now(), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  execFileSync(process.execPath, ["scripts/export-schema.mjs"], {
    stdio: "inherit",
    env: { ...process.env, DEARLY_SYNC_LOCAL: "1" },
  });
}
const m = JSON.parse(read("docs/database/manifest.json"));
if (JSON.stringify(m.versions) !== JSON.stringify(files))
  throw Error("Refresh the local schema export");
const sql = read("scripts/schema-inventory.sql");
const expected = {
  columns: m.columns.map((c) =>
    [c.table_name, c.column_name, c.data_type, c.is_nullable].join("|"),
  ),
  rls: m.rls.map((t) => [t.tablename, t.rowsecurity].join("|")),
  functions: m.functions.map((f) =>
    [f.proname, f.arguments, f.security_definer].join("|"),
  ),
};
function compare(actual, label) {
  for (const [k, v] of Object.entries(expected)) {
    const missing = v.filter((x) => !actual[k].includes(x)),
      extra = actual[k].filter((x) => !v.includes(x));
    if (missing.length || extra.length)
      throw Error(
        label +
          " " +
          k +
          " differ: " +
          JSON.stringify({
            missing: missing.slice(0, 5),
            extra: extra.slice(0, 5),
          }),
      );
  }
  console.log(
    label +
      " matched " +
      files.length +
      " migrations, " +
      expected.rls.length +
      " tables, " +
      expected.columns.length +
      " columns and " +
      expected.functions.length +
      " function signatures.",
  );
}
if (!existsSync(root + "/PG_VERSION"))
  throw Error("Initialize the local database with npm run db:sync");
const { PGlite } = await import("@electric-sql/pglite");
const db = new PGlite(resolve(root));
try {
  const versions = (
    await db.query("select version from dearly_migrations order by version")
  ).rows.map((r) => r.version);
  if (
    JSON.stringify(versions) !==
    JSON.stringify(files.map((f) => f.split("_")[0]))
  )
    throw Error("Local database migration history differs");
  compare((await db.query(sql)).rows[0].inventory, "PGlite");
} finally {
  await db.close();
}
if (todo.length) {
  const preview = cli(
    "db",
    "push",
    "--remote=" + ref,
    "--dry-run",
    "--output-format",
    "json",
  );
  if (
    preview.target.project_ref !== ref ||
    JSON.stringify(preview.migrations) !== JSON.stringify(todo) ||
    preview.roles.length ||
    preview.seeds.length
  )
    throw Error("Unexpected dry run");
  cli("db", "push", "--remote=" + ref, "--yes", "--output-format", "json");
  if (pending().length) throw Error("Incomplete push");
}
compare(
  cli(
    "db",
    "query",
    "--remote=" + ref,
    "--read-only",
    "--file",
    "scripts/schema-inventory.sql",
  ).rows[0].inventory,
  "Supabase",
);
