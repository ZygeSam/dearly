import { spawn } from "node:child_process";
import { isolatedTestEnv } from "./test-env.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
const port = 3102,
  origin = "http://127.0.0.1:" + port;
const mode = process.argv[2] || "core";
if (!["core", "expiry", "release", "trials"].includes(mode))
  throw new Error("Unknown smoke mode");
// Refuse to hit a preexisting development server on this port.
const probe = createServer();
await new Promise((resolve, reject) => {
  probe.once("error", reject);
  probe.listen(port, "127.0.0.1", () => probe.close(resolve));
});
const dir = await mkdtemp(path.join(tmpdir(), "dearly-http-"));
const env = isolatedTestEnv(
  origin,
  path.join(dir, "db"),
  mode === "expiry" ? "5s" : "7d",
  mode === "release",
);
if (mode === "trials") {
  env.FREE_TRIAL_LIMIT = "10";
  env.GUEST_FREE_TRIAL_LIMIT = "10";
}
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    mode === "release" ? "start" : "dev",
    ...(mode === "release" ? [] : ["--webpack"]),
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  { env, stdio: "inherit" },
);
try {
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error("Test server exited");
    try {
      const response = await fetch(origin + "/api/health");
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await sleep(1000);
  }
  if (!ready) throw new Error("Test server startup timed out");
  const runner = spawn(
    process.execPath,
    [
      mode === "expiry"
        ? "scripts/smoke-expiry.mjs"
        : mode === "release"
          ? "scripts/smoke-release.mjs"
          : "scripts/smoke-http.mjs",
    ],
    {
      env,
      stdio: "inherit",
    },
  );
  const code = await new Promise((resolve, reject) => {
    runner.once("error", reject);
    runner.once("exit", resolve);
  });
  if (code !== 0) process.exitCode = 1;
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once("exit", resolve);
  });
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
}
