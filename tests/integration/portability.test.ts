import { it, expect } from "vitest";
import { mkdir, writeFile, readdir } from "node:fs/promises";
import { createLocalDb } from "@/shared/infrastructure/database";

const types: Record<string, string[]> = {
  "character varying": ["text", "longtext", "nvarchar(max)", "clob"],
  inet: ["inet", "varchar(50)", "varchar(50)", "varchar2(50)"],
  uuid: ["uuid", "char(36)", "uniqueidentifier", "varchar2(36)"],
  text: ["text", "longtext", "nvarchar(max)", "clob"],
  "timestamp with time zone": [
    "timestamptz",
    "datetime(6)",
    "datetimeoffset(6)",
    "timestamp(6) with time zone",
  ],
  "timestamp without time zone": [
    "timestamp",
    "datetime(6)",
    "datetime2(6)",
    "timestamp(6)",
  ],
  date: ["date", "date", "date", "date"],
  integer: ["integer", "int", "int", "number(10)"],
  smallint: ["smallint", "smallint", "smallint", "number(5)"],
  bigint: ["bigint", "bigint", "bigint", "number(19)"],
  boolean: ["boolean", "tinyint(1)", "bit", "number(1)"],
  jsonb: ["jsonb", "json", "nvarchar(max)", "clob"],
  numeric: ["numeric", "decimal(65,20)", "decimal(38,12)", "number"],
  bytea: ["bytea", "longblob", "varbinary(max)", "blob"],
  ARRAY: ["jsonb", "json", "nvarchar(max)", "clob"],
};
it("maps every application column for offline schema transfer", async () => {
  if (
    process.env.DEARLY_SYNC_LOCAL === "1" &&
    process.env.DEARLY_EXPORT_SCHEMA === "1"
  ) {
    const local = await createLocalDb(".dearly-data/db");
    await local.close();
  }
  const db = await createLocalDb();
  try {
    const columns = (
      await db.query<{
        table_name: string;
        column_name: string;
        data_type: string;
        is_nullable: string;
      }>(
        `select table_name,column_name,data_type,character_maximum_length,udt_name,is_nullable,column_default,is_identity from information_schema.columns where table_schema='public' and table_name<>'dearly_migrations' order by table_name,ordinal_position`,
      )
    ).rows;
    const tables = [...new Set(columns.map((c) => c.table_name))];
    expect(tables).toContain("purchases");
    expect([
      ...new Set(columns.map((c) => c.data_type).filter((t) => !types[t])),
    ]).toEqual([]);
    const inspect = async (sql: string) => (await db.query(sql)).rows;
    const manifest = {
      versions: (await readdir("supabase/migrations"))
        .filter((f) => f.endsWith(".sql"))
        .sort(),
      columns,
      constraints: await inspect(
        "select conrelid::regclass::text as source,conname,pg_get_constraintdef(oid) as definition from pg_constraint where connamespace='public'::regnamespace and conrelid<>'dearly_migrations'::regclass order by 1,2",
      ),
      indexes: await inspect(
        "select tablename,indexdef from pg_indexes where schemaname='public' and tablename<>'dearly_migrations' order by 1,2",
      ),
      functions: await inspect(
        "select proname,pg_get_function_identity_arguments(oid) as arguments,prosecdef as security_definer from pg_proc where pronamespace='public'::regnamespace order by 1,2",
      ),
      triggers: await inspect(
        "select pg_get_triggerdef(oid) as definition from pg_trigger where not tgisinternal order by 1",
      ),
      rls: await inspect(
        "select tablename,rowsecurity from pg_tables where schemaname='public' and tablename<>'dearly_migrations' order by 1",
      ),
      policies: await inspect(
        "select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' order by 1,2",
      ),
    };
    const dir = "docs/database";
    const emit = process.env.DEARLY_EXPORT_SCHEMA === "1";
    if (emit) {
      await mkdir(dir, { recursive: true });
      await writeFile(
        dir + "/manifest.json",
        JSON.stringify(manifest, null, 2) + "\n",
      );
    }
    for (const [i, engine] of [
      "postgresql",
      "mysql",
      "mssql",
      "oracle",
    ].entries()) {
      const quote = (name: string) => {
        if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw Error("Review identifier");
        return i === 1
          ? "\u0060" + name + "\u0060"
          : i === 2
            ? "[" + name + "]"
            : '"' + name + '"';
      };
      const ddl =
        "-- Empty staging schema only. Use an isolated target. No application permissions, keys, defaults or business logic.\n" +
        tables
          .map(
            (t) =>
              "CREATE TABLE " +
              quote("stage_" + t) +
              " (\n" +
              columns
                .filter((c) => c.table_name === t)
                .map(
                  (c) =>
                    "  " +
                    quote(c.column_name) +
                    " " +
                    types[c.data_type][i] +
                    (c.is_nullable === "NO" &&
                    !(i === 3 && c.data_type === "text")
                      ? " NOT NULL"
                      : ""),
                )
                .join(",\n") +
              "\n);",
          )
          .join("\n\n") +
        "\n";
      if (i === 0) await db.exec(ddl);
      if (emit) await writeFile(dir + "/" + engine + "-stage.sql", ddl);
    }
  } finally {
    await db.close();
  }
});
