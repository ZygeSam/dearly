// Offline operator tool. No access to application credentials or HTTP routes.
import { execFileSync } from "node:child_process";
import { openSync, closeSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

function execute(command, args, service, output, input) {
  return execFileSync(command, args, {
    env: { ...process.env, PGSERVICE: service },
    windowsHide: true,
    encoding: "utf8",
    input,
    stdio: [input ? "pipe" : "ignore", output ?? "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
}
export function postgresTransfer(run = execute) {
  function inspect(file) {
    const list = run("pg_restore", ["--list", resolve(file)], "");
    for (const table of ["letters", "purchases"]) {
      if (
        !list.includes(" TABLE public " + table + " ") ||
        !list.includes(" TABLE DATA public " + table + " ")
      )
        throw Error("Missing application schema or data");
    }
  }
  function inventory(service) {
    const sql = `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
 SELECT format('SELECT %L, count(*) FROM public.%I;',tablename,tablename)
 FROM pg_tables WHERE schemaname='public' ORDER BY tablename
 \\gexec
 COMMIT;`;
    return run(
      "psql",
      ["-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1", "-f", "-"],
      service,
      undefined,
      sql,
    );
  }
  return {
    inspect,
    exportArchive(service, file) {
      const fd = openSync(file, "wx", 0o600);
      try {
        run(
          "pg_dump",
          ["--no-password", "--format=custom", "--schema=public"],
          service,
          fd,
        );
      } finally {
        closeSync(fd);
      }
      inspect(file);
    },
    verify(source, target) {
      if (!source || !target || source === target)
        throw Error("Choose distinct services");
      const expected = inventory(source);
      if (!expected.includes("letters|") || expected !== inventory(target))
        throw Error("Table counts differ");
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [command, a, b] = process.argv.slice(2);
  const tool = postgresTransfer();
  try {
    if (command === "export" && a && b) tool.exportArchive(a, b);
    else if (command === "inspect" && a) tool.inspect(a);
    else if (command === "verify" && a && b) tool.verify(a, b);
    else throw Error("Invalid arguments");
    console.log("Database " + command + " check passed.");
  } catch {
    console.error(
      "Database transfer check failed. Check PostgreSQL tools, services, archive and counts. Do not cut over.",
    );
    process.exitCode = 1;
  }
}
