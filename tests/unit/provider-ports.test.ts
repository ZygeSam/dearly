import { postgresTransfer } from "../../scripts/database-transfer.mjs";
import { test, expect, vi } from "vitest";
import { migrateSchema } from "@/shared/application/database";
import { selectDatabase } from "@/shared/infrastructure/database";
import { paymentRouter, type PaymentProvider } from "@/modules/commerce/public";
import { createNotifications } from "@/modules/notifications/public";
import { resendEmail } from "@/modules/notifications/infrastructure/resend";
test("versioned schema changes skip applied versions and preserve order", async () => {
  const apply = vi.fn();
  await migrateSchema(
    { applied: async (id) => id === "01", apply },
    ["03_c.sql", "README", "01_a.sql", "02_b.sql"],
    async (name) => name,
  );
  expect(apply.mock.calls).toEqual([
    ["02", "02_b.sql"],
    ["03", "03_c.sql"],
  ]);
});
test("database adapters cannot silently fall back on bad configuration", () => {
  const pglite = { rpc: vi.fn() },
    supabase = { rpc: vi.fn() };
  const env = { NODE_ENV: "test" } as NodeJS.ProcessEnv;
  expect(selectDatabase(env, { pglite, supabase })).toBe(pglite);
  expect(
    selectDatabase(
      {
        ...env,
        NEXT_PUBLIC_SUPABASE_URL: "url",
        SUPABASE_SERVICE_ROLE_KEY: "key",
      },
      { pglite, supabase },
    ),
  ).toBe(supabase);
  for (const config of [
    { NEXT_PUBLIC_SUPABASE_URL: "url" },
    { DATABASE_PROVIDER: "constructor" },
    { DATABASE_PROVIDER: "supabase" },
    { NODE_ENV: "production" },
  ])
    expect(() =>
      selectDatabase({ ...env, ...config } as NodeJS.ProcessEnv, {
        pglite,
        supabase,
      }),
    ).toThrow();
});
test("historical attempts keep their processor when defaults change", async () => {
  const adapter = () =>
    ({
      enabled: () => true,
      initialize: vi.fn(),
      verify: vi.fn(),
    }) satisfies PaymentProvider;
  const first = adapter(),
    second = adapter();
  const router = paymentRouter({ first, second }, "second", "first");
  const suffix = "a".repeat(48);
  await router.verify("dearly-" + suffix);
  await router.verify("dearly-second-" + suffix);
  expect(first.verify).toHaveBeenCalledTimes(1);
  expect(second.verify).toHaveBeenCalledTimes(1);
  expect(() => router.verify("dearly-unknown-" + suffix)).toThrow();
});
test("email adapters are interchangeable without sending real mail", async () => {
  const send = vi.fn(async () => Response.json({ id: "accepted" }));
  const other = { send: vi.fn(async () => ({ providerMessageId: "other" })) };
  const service = createNotifications(
    { resend: resendEmail("test", "test@example.test", send), other },
    "resend",
  );
  const message = {
    id: "receipt-1",
    to: "a@example.test",
    subject: "Receipt",
    text: "Thank you",
  };
  expect(await service.sendEmail(message)).toEqual({
    providerMessageId: "accepted",
  });
  expect(await service.sendEmail(message, "other")).toEqual({
    providerMessageId: "other",
  });
  expect(send).toHaveBeenCalledTimes(1);
  await expect(service.sendEmail(message, "missing")).rejects.toThrow();
});

test("archive and target checks reject missing data or unequal row counts", () => {
  const run = vi
    .fn()
    .mockReturnValue(
      "1 TABLE public letters owner\n2 TABLE DATA public letters owner",
    );
  const transfer = postgresTransfer(run);
  expect(() => transfer.inspect("sample.dump")).toThrow();
  run
    .mockReturnValueOnce("letters|3\npurchases|1")
    .mockReturnValueOnce("letters|2\npurchases|1");
  expect(() => transfer.verify("source", "target")).toThrow();
  run.mockReturnValue("letters|3\npurchases|1");
  expect(() => transfer.verify("source", "target")).not.toThrow();
});
