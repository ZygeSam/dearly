// Cross-platform Playwright server entry point. Use a fresh temporary DB per run.
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isolatedTestEnv } from "./test-env.mjs";

const [mode, port, duration = "7d"] = process.argv.slice(2);
if (!["dev", "start"].includes(mode) || !/^[0-9]{4,5}$/.test(port))
  throw new Error("Use test-server.mjs <dev|start> <port> [duration]");
const dir = await mkdtemp(path.join(tmpdir(), "dearly-playwright-"));
const env = isolatedTestEnv(
  "http://127.0.0.1:" + port,
  path.join(dir, "db"),
  duration,
  mode === "start",
);
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    mode,
    ...(mode === "dev" ? ["--webpack"] : []),
    "--hostname",
    "127.0.0.1",
    "--port",
    port,
  ],
  { env, stdio: "inherit" },
);

for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill(signal));
try {
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 0));
  });
} finally {
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  }).catch(() => {});
}
