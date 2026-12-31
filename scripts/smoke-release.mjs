import assert from "node:assert/strict";
const origin = process.env.SMOKE_ORIGIN;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || ""))
  throw new Error("Local isolated host only");
const root = await fetch(origin);
assert.equal(root.status, 200);
const csp = root.headers.get("content-security-policy");
assert.match(csp, /default-src 'self'/);
assert.doesNotMatch(csp, /unsafe-eval/);
assert.equal(root.headers.get("strict-transport-security"), "max-age=31536000");
assert.equal((await fetch(origin + "/api/health")).status, 200);
assert.equal((await fetch(origin + "/api/ready")).status, 503);
for (const route of [
  "/api/account",
  "/api/trials",
  "/api/policy",
  "/api/catalogue",
  "/api/public/letters/" + "x".repeat(43),
]) {
  const r = await fetch(origin + route);
  assert.equal(r.status, 503);
  assert.match(r.headers.get("cache-control"), /no-store/);
  assert.equal((await r.json()).error, "not_configured");
}
console.log(
  "Optimized build fail-closed release test passed: production security headers, health, readiness and no public data when unconfigured.",
);
