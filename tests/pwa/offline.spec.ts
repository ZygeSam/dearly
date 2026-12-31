import { test, expect } from "@playwright/test";
test("production manifest, service worker and generic offline fallback do not cache private routes", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Some things/ }),
  ).toBeVisible();
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBe(true);
  const m = await manifest.json();
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toContain("512x512");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.evaluate(async () => {
    await fetch("/api/health");
    await fetch("/api/public/letters/" + "x".repeat(43));
    await fetch("/api/catalogue");
  });
  const caches = await page.evaluate(async () => {
    const names = await window.caches.keys();
    return (
      await Promise.all(
        names.map(async (n) =>
          (await (await window.caches.open(n)).keys()).map(
            (r) => new URL(r.url).pathname,
          ),
        ),
      )
    ).flat();
  });
  expect(caches.some((p) => p === "/offline.html")).toBe(true);
  expect(
    caches.every(
      (p) =>
        p.startsWith("/icons/") ||
        p.startsWith("/_next/static/") ||
        p === "/offline.html",
    ),
  ).toBe(true);
  await context.setOffline(true);
  await page.goto("/open/" + "x".repeat(43));
  await expect(
    page.getByRole("heading", { name: "A moment away." }),
  ).toBeVisible();
  await context.setOffline(false);
});
