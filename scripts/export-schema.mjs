import { execFileSync } from "node:child_process";
execFileSync(
  process.execPath,
  [
    "node_modules/vitest/vitest.mjs",
    "run",
    "tests/integration/portability.test.ts",
  ],
  { stdio: "inherit", env: { ...process.env, DEARLY_EXPORT_SCHEMA: "1" } },
);
