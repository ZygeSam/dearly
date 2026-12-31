import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
// Explicitly run against an isolated local development server. Do not target a production host.
const origin = process.env.SMOKE_ORIGIN || "http://127.0.0.1:3102";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw new Error("Only isolated local HTTP test hosts are permitted");
const jobsSecret = process.env.JOBS_SECRET;
if (!jobsSecret || jobsSecret.length < 32)
  throw new Error("Set an isolated test JOBS_SECRET (32+ characters)");
const trialLimit = Number(process.env.FREE_TRIAL_LIMIT || "3");
assert.ok(Number.isInteger(trialLimit) && trialLimit >= 1 && trialLimit <= 10);
const cookies = new Map();
async function call(
  path,
  { method = "GET", data, owner = false, headers = {} } = {},
) {
  const res = await fetch(origin + path, {
    method,
    headers: {
      ...(method !== "GET" ? { Origin: origin } : {}),
      ...(owner && cookies.size
        ? { Cookie: [...cookies.values()].join("; ") }
        : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: data ? JSON.stringify(data) : undefined,
    redirect: "manual",
  });
  // Publishing may set a device cookie without rotating the guest session.
  if (owner) {
    for (const header of res.headers.getSetCookie()) {
      const pair = header.split(";")[0];
      const key = pair.slice(0, pair.indexOf("="));
      if (pair === key + "=" || /;\s*max-age=0(?:;|$)/i.test(header))
        cookies.delete(key);
      else cookies.set(key, pair);
    }
  }
  const raw = await res.text();
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    value = raw;
  }
  return { status: res.status, headers: res.headers, value };
}
const sample = {
  occasion: "christmas",
  template: "wax-seal",
  senderDisplayName: "Synthetic sender",
  recipientDisplayName: "Synthetic receiver",
  message: "Smoke test " + randomUUID() + " <script>alert(1)</script>",
  signoff: "With gratitude",
};
function assertRecipientShell(html) {
  assert.match(html, /class="recipient-shell"/);
  assert.match(html, /class="recipient-brand"/);
  assert.doesNotMatch(html, /<nav[^>]*aria-label="Main navigation"/);
  assert.doesNotMatch(html, /<a[^>]*href="\/dashboard"/);
  assert.doesNotMatch(html, /<a[^>]*href="\/account(?:[?"])/);
  assert.doesNotMatch(html, /class="header-inner"/);
  assert.doesNotMatch(html, /class="footer-inner"/);
}
async function verify() {
  const home = await call("/");
  assert.equal(home.status, 200);
  assert.match(home.value, /<nav[^>]*aria-label="Main navigation"/);
  assert.match(home.value, /<a[^>]*href="\/dashboard"/);
  assert.match(home.value, /<a[^>]*href="\/account"/);
  assert.equal((await call("/api/letters")).status, 401);
  const newVisitorTrials = await call("/api/trials");
  assert.equal(newVisitorTrials.status, 200);
  assert.match(newVisitorTrials.headers.get("cache-control"), /no-store/);
  assert.deepEqual(newVisitorTrials.value, {
    letterCost: 10,
    limit: trialLimit,
    used: 0,
    remaining: trialLimit,
  });
  const creator = await call("/create");
  assert.match(creator.value, /<a[^>]*href="\/dashboard"/);
  const firstEntry = await call("/create?source=recipient");
  const secondEntry = await call("/create?source=recipient");
  // A streaming response can send the redirect as a refresh tag after headers.
  function draftLocation(entry) {
    assert.match(entry.headers.get("cache-control"), /no-store/);
    let location = entry.headers.get("location");
    if (entry.status === 200) {
      const tag = entry.value.match(
        /<meta\b[^>]*http-equiv="refresh"[^>]*>/i,
      )?.[0];
      assert.ok(tag, "Missing streamed draft redirect");
      location = tag
        .match(/content="\d+;\s*url=([^"]+)"/i)?.[1]
        ?.replaceAll("&amp;", "&");
    } else assert.equal(entry.status, 307);
    assert.match(location, /^\/create\?draft=[a-f0-9-]{36}&source=recipient$/);
    return location;
  }
  const firstDraft = draftLocation(firstEntry);
  assert.notEqual(firstDraft, draftLocation(secondEntry));
  const freshEditor = await call(firstDraft);
  assert.equal(freshEditor.status, 200);
  assert.doesNotMatch(freshEditor.value, /Your letter is already sent/);

  const accountPage = await call("/account");
  assert.equal(accountPage.status, 200);
  assert.match(accountPage.headers.get("cache-control"), /no-store/);
  assert.deepEqual((await call("/api/account")).value, {
    enabled: false,
    signedIn: false,
    namespace: "guest",
    sessionExpired: false,
    claimAvailable: false,
  });
  assert.equal(
    (await call("/api/account/claim", { method: "POST" })).status,
    401,
  );
  assert.equal(
    (
      await call("/api/account/code", {
        method: "POST",
        data: { email: "mock@example.test" },
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await call("/api/account/verify", {
        method: "POST",
        data: { email: "mock@example.test", code: "invalid" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/api/account/code", {
        method: "POST",
        data: { email: "mock@example.test" },
        headers: { Origin: "https://foreign.invalid" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("/api/account/password", {
        method: "POST",
        data: {
          action: "register",
          email: "synthetic@example.test",
          password: "short",
        },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/api/account/password", {
        method: "POST",
        data: {
          action: "login",
          email: "synthetic@example.test",
          password: "synthetic-password-123",
        },
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await call("/api/account/password", {
        method: "POST",
        data: {
          action: "login",
          email: "synthetic@example.test",
          password: "synthetic-password-123",
        },
        headers: { Origin: "https://foreign.invalid" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await call("/api/account/google", { method: "POST" })).status,
    503,
  );
  const confirmPage = await call("/account/confirm");
  assert.equal(confirmPage.status, 200);
  assert.match(confirmPage.headers.get("cache-control"), /no-store/);
  assert.equal(confirmPage.headers.get("referrer-policy"), "no-referrer");
  assert.equal((await call("/api/account/link")).status, 405);
  assert.equal(
    (
      await call("/api/account/link", {
        method: "POST",
        data: { tokenHash: "a".repeat(64) },
      })
    ).status,
    503,
  );
  assert.equal(
    (
      await call("/api/account/link", {
        method: "POST",
        data: { tokenHash: "a".repeat(64) },
        headers: { Origin: "https://foreign.invalid" },
      })
    ).status,
    403,
  );
  assert.equal((await call("/api/health")).status, 200);
  assert.equal((await call("/api/ready")).status, 200);
  const catalogue = await call("/api/catalogue");
  assert.deepEqual(catalogue.value, {
    offers: [],
    walletEnabled: false,
    extensionDays: 0,
    sampleCheckout: false,
    processors: [],
    items: [],
    checkoutEnabled: false,
    market: null,
  });
  assert.deepEqual((await call("/api/policy")).value, {
    maxChars: 3000,
    freeDurationSeconds: 604800,
    freeDurationDays: 7,
  });
  assert.match(
    home.headers.get("content-security-policy"),
    /default-src 'self'/,
  );
  assert.match(home.headers.get("content-security-policy"), /frame-src 'none'/);
  assert.equal(home.headers.get("x-content-type-options"), "nosniff");
  assert.equal(home.headers.get("referrer-policy"), "no-referrer");
  assert.equal(
    (
      await call("/api/letters", {
        method: "POST",
        data: sample,
        headers: { "Content-Type": "text/plain" },
      })
    ).status,
    415,
  );
  assert.equal(
    (
      await call("/api/letters", {
        method: "POST",
        data: { ...sample, freeDurationSeconds: 1 },
      })
    ).status,
    400,
  );

  assert.equal(
    (
      await call("/api/letters", {
        method: "POST",
        data: sample,
        headers: { Origin: "https://foreign.invalid" },
      })
    ).status,
    403,
  );
  const draft = await call("/api/letters", {
    method: "POST",
    owner: true,
    data: sample,
  });
  assert.equal(draft.status, 201);
  assert.match(draft.headers.get("set-cookie"), /HttpOnly/i);
  assert.match(draft.headers.get("set-cookie"), /SameSite=Lax/i);
  assert.match(draft.headers.get("x-request-id"), /^[a-f0-9-]{36}$/i);
  const id = draft.value.letter.id;
  const cookie = cookies.get("dearly_guest");
  assert.ok(cookie);
  const forgedCookie = cookie + "; dearly_account=" + "a".repeat(43);
  const expiredAccount = await call("/api/account", {
    headers: { Cookie: forgedCookie },
  });
  assert.equal(expiredAccount.value.sessionExpired, true);
  assert.equal(expiredAccount.value.namespace, null);
  assert.equal(
    (await call("/api/letters/" + id, { headers: { Cookie: forgedCookie } }))
      .status,
    401,
  );
  assert.equal(
    (
      await call("/api/letters/" + id, {
        owner: true,
        headers: { "X-Dearly-Draft-Context": "account:" + "0".repeat(64) },
      })
    ).status,
    409,
  );
  assert.equal((await call("/api/letters/" + id)).status, 401);
  assert.equal(
    (
      await call("/api/letters/" + id, {
        headers: { Cookie: cookie + ".extra" },
      })
    ).status,
    401,
  );
  assert.equal(
    (await call("/api/letters/" + id, { method: "PATCH", data: sample }))
      .status,
    401,
  );
  const patch = await call("/api/letters/" + id, {
    method: "PATCH",
    owner: true,
    data: sample,
  });
  assert.equal(patch.status, 200);
  assert.equal((await call("/api/letters", { owner: true })).status, 401);
  const publicationAttempts = await Promise.all(
    Array.from({ length: 2 }, () =>
      call("/api/letters/" + id + "/publish", { method: "POST", owner: true }),
    ),
  );
  assert.deepEqual(publicationAttempts.map((x) => x.status).sort(), [200, 409]);
  const published = publicationAttempts.find((x) => x.status === 200);
  assert.equal(published.status, 200);
  assert.ok(published.value.expiresAt);
  const link = new URL(published.value.url);
  assert.equal(link.origin, origin);
  const path = link.pathname,
    token = path.split("/").pop();
  const read = await call("/api/public/letters/" + token);
  assert.equal(read.status, 200);
  assert.equal(
    (
      await call("/api/public/letters/" + token, {
        headers: { Cookie: forgedCookie },
      })
    ).status,
    200,
  );
  assert.equal(read.value.letter.message, sample.message);
  assert.equal(read.value.letter.id, undefined);
  assert.match(read.headers.get("cache-control"), /no-store/);
  assert.equal(
    Date.parse(read.value.letter.expiresAt) -
      Date.parse(read.value.letter.publishedAt),
    604800000,
  );
  // Bounded local burst, not a production capacity measurement.
  const timings = [];
  for (let batch = 0; batch < 4; batch++) {
    await Promise.all(
      Array.from({ length: 12 }, async () => {
        const started = performance.now();
        const response = await call("/api/public/letters/" + token);
        assert.equal(response.status, 200);
        assert.equal(response.value.letter.message, sample.message);
        assert.match(response.headers.get("cache-control"), /no-store/);
        timings.push(performance.now() - started);
      }),
    );
  }
  timings.sort((a, b) => a - b);
  console.log(
    "Local synthetic read burst: 48 successful requests, 12 concurrent; p95=" +
      Math.round(timings[Math.ceil(timings.length * 0.95) - 1]) +
      "ms (not a production benchmark).",
  );

  const html = await call(path);
  assert.equal(html.status, 200);
  assertRecipientShell(html.value);
  const ownerReader = await call(path, { owner: true });
  assertRecipientShell(ownerReader.value);
  assert.match(html.headers.get("cache-control"), /no-store/);
  const headings = Array.from(
    html.value.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi),
    (m) => m[1].replace(/<[^>]*>/g, "").trim(),
  );
  assert.ok(
    headings.includes("Something for Synthetic receiver"),
    JSON.stringify(headings),
  );
  assert.ok(html.value.includes('class="recipient-text recipient-fallback"'));
  assert.ok(html.value.includes('href="' + path + '/text"'));
  assert.ok(html.value.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!html.value.includes("<script>alert(1)</script>"));
  const textOnly = await call(path + "/text");
  assert.equal(textOnly.status, 200);
  assertRecipientShell(textOnly.value);
  assert.ok(textOnly.value.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.match(textOnly.headers.get("cache-control"), /no-store/);
  assert.equal(
    (
      await call("/api/reactions", {
        method: "POST",
        data: { token, reaction: "grateful" },
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call("/api/reports", {
        method: "POST",
        data: { token, reason: "spam", details: "Synthetic report" },
      })
    ).status,
    201,
  );
  // Guest can immediately share, but cannot view or manage the archive.
  assert.equal((await call("/api/letters/" + id, { owner: true })).status, 401);
  for (const action of ["rotate", "revoke", "delete"]) {
    assert.equal(
      (
        await call("/api/letters/" + id + "/" + action, {
          method: "POST",
          owner: true,
        })
      ).status,
      401,
    );
  }
  assert.equal((await call("/api/public/letters/" + token)).status, 200);
  assert.deepEqual((await call("/api/trials", { owner: true })).value, {
    letterCost: 10,
    limit: trialLimit,
    used: 1,
    remaining: trialLimit - 1,
  });
  for (let i = 1; i <= trialLimit; i++) {
    const next = await call("/api/letters", {
      method: "POST",
      owner: true,
      data: sample,
    });
    assert.equal(next.status, 201);
    const result = await call(
      "/api/letters/" + next.value.letter.id + "/publish",
      { method: "POST", owner: true },
    );
    if (i < trialLimit) assert.equal(result.status, 200);
    else {
      assert.equal(result.status, 402);
      assert.equal(result.value.error, "trial_limit_reached");
      assert.equal(
        (await call("/api/letters/" + next.value.letter.id, { owner: true }))
          .value.letter.status,
        "draft",
      );
    }
  }
  assert.deepEqual((await call("/api/trials", { owner: true })).value, {
    letterCost: 10,
    limit: trialLimit,
    used: trialLimit,
    remaining: 0,
  });
  const independentVisitorTrials = await call("/api/trials");
  assert.equal(independentVisitorTrials.status, 200);
  assert.match(
    independentVisitorTrials.headers.get("cache-control"),
    /no-store/,
  );
  assert.deepEqual(independentVisitorTrials.value, {
    letterCost: 10,
    limit: trialLimit,
    used: 0,
    remaining: trialLimit,
  });
  const unavailable = await call("/open/" + "x".repeat(43));
  assertRecipientShell(unavailable.value);
  assert.match(unavailable.value, /This letter is unavailable/);
  assert.doesNotMatch(unavailable.value, /<a[^>]*href="\/create(?:\?|")/);
  assert.equal((await call("/api/jobs", { method: "POST" })).status, 401);
  assert.equal(
    (
      await call("/api/jobs", {
        method: "POST",
        headers: { Authorization: "Bearer " + jobsSecret },
      })
    ).status,
    200,
  );
  const premium = await call("/api/letters", {
    method: "POST",
    owner: true,
    data: { ...sample, template: "frosted-window" },
  });
  assert.equal(premium.status, 201);
  assert.equal(
    (
      await call("/api/letters/" + premium.value.letter.id + "/publish", {
        method: "POST",
        owner: true,
      })
    ).status,
    402,
  );
  assert.equal(
    (
      await call("/api/webhooks/paystack", {
        method: "POST",
        data: { event: "charge.success" },
      })
    ).status,
    401,
  );
  console.log(
    "HTTP smoke passed: readiness, disabled auth, stale/forged identity, policy, empty catalogue, CSRF, cookie, create/edit/publish, guest archive denial, trial limit, server-rendered recipient-only shell, creator navigation separation, fallback, reaction/report, guest management denial, jobs authorization, premium guard and forged webhook rejection.",
  );
}
await verify();
