import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const origin = process.env.SMOKE_ORIGIN;
if (
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin || "") ||
  process.env.LETTER_LINK_EXPIRY !== "5s"
)
  throw new Error("Only the isolated five-second test server is supported");
let cookie = "";
async function call(path, method = "GET", body, authenticated = false) {
  const res = await fetch(origin + path, {
    method,
    headers: {
      ...(method === "POST" ? { Origin: origin } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(authenticated && cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (authenticated && res.headers.has("set-cookie"))
    cookie = res.headers.get("set-cookie").split(";")[0];
  return { status: res.status, data: await res.json() };
}
const policy = await call("/api/policy");
assert.deepEqual(policy.data, {
  maxChars: 3000,
  freeDurationSeconds: 5,
  freeDurationDays: null,
});
const letter = {
  occasion: "christmas",
  template: "wax-seal",
  senderDisplayName: "Synthetic",
  recipientDisplayName: "Synthetic",
  message: "Short expiry smoke test",
  signoff: "",
};
// Warm up the public endpoint before starting a five-second clock.
await call("/api/public/letters/" + "x".repeat(43));
const created = await call("/api/letters", "POST", letter, true);
assert.equal(created.status, 201);
const id = created.data.letter.id;
const published = await call(
  "/api/letters/" + id + "/publish",
  "POST",
  undefined,
  true,
);
assert.equal(published.status, 200);
const url = new URL(published.data.url);
assert.equal(url.origin, origin);
const publicPath = "/api/public/letters/" + url.pathname.split("/").pop();
const open = await call(publicPath);
assert.equal(open.status, 200);
assert.equal(
  Date.parse(open.data.letter.expiresAt) -
    Date.parse(open.data.letter.publishedAt),
  5000,
);
await sleep(
  Math.max(0, Date.parse(published.data.expiresAt) - Date.now()) + 300,
);
assert.equal((await call(publicPath)).status, 404);
const token = url.pathname.split("/").pop();
assert.equal(
  (await call("/api/reactions", "POST", { token, reaction: "grateful" }))
    .status,
  404,
);
assert.equal(
  (
    await call("/api/reports", "POST", {
      token,
      reason: "spam",
      details: "Synthetic",
    })
  ).status,
  404,
);
assert.equal(
  (await call("/api/letters/" + id + "/rotate", "POST", undefined, true))
    .status,
  401,
);

const archived = await call("/api/letters/" + id, "GET", undefined, true);
assert.equal(archived.status, 401);
assert.equal((await call("/api/trials", "GET", undefined, true)).data.used, 1);
const html = await fetch(origin + url.pathname);
assert.match(await html.text(), /This letter is unavailable/);
const jobs = await fetch(origin + "/api/jobs", {
  method: "POST",
  headers: { Authorization: "Bearer " + process.env.JOBS_SECRET },
});
assert.equal(jobs.status, 200);
assert.equal((await jobs.json()).expired, 1);
console.log(
  "Five-second expiry HTTP test passed: accessible before expiry, inaccessible after expiry, guest archive denied, trial remains consumed and scheduled job archives once.",
);
