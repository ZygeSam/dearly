import { test, expect } from "@playwright/test";
test("isolated catalogue and page load under four concurrent readers", async ({
  request,
  baseURL,
}) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1")
    throw Error("Only run on isolated test server");
  const samples: number[] = [];
  for (const path of ["/reveals", "/api/reveals"]) {
    const warm = await request.get(path);
    expect(warm.status()).toBe(200);
    await warm.dispose();
  }
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let i = 0; i < 8; i++) {
        const start = performance.now();
        const result = await request.get(i % 2 ? "/reveals" : "/api/reveals");
        expect(result.status()).toBe(200);
        samples.push(performance.now() - start);
        await result.dispose();
      }
    }),
  );
  samples.sort((a, b) => a - b);
  console.log(
    "32 warm local requests, concurrency 4, p95 ms",
    Math.round(samples[30]),
  );
});
