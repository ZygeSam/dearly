import { expect, it, vi, afterEach } from "vitest";
import { databaseFetch } from "@/shared/infrastructure/resilient-fetch";
afterEach(() => {
  vi.unstubAllGlobals();
});
it("recovers read failures without retrying payments, sessions or permission errors", async () => {
  const stub = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(new Response("ok"));
  vi.stubGlobal("fetch", stub);
  const call = (rpc: string, action: string) =>
    databaseFetch("https://example.invalid/rest/v1/rpc/" + rpc, {
      method: "POST",
      body: JSON.stringify({ p_action: action }),
    });
  expect(await (await call("app_reveals_v25", "catalogue")).text()).toBe("ok");
  expect(stub).toHaveBeenCalledTimes(2);
  for (const [rpc, action] of [
    ["app_payment_v10", "fulfill"],
    ["app_account_session_v6", "open"],
    ["app_exchange_v23", "exchange"],
    ["app_reveals_v25", "set_letter_reveal"],
    ["app_finance_v23", "expense"],
  ]) {
    stub.mockClear().mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect((await call(rpc, action)).status).toBe(503);
    expect(stub).toHaveBeenCalledTimes(1);
  }
  stub.mockClear().mockResolvedValueOnce(new Response(null, { status: 403 }));
  await call("app_account_session_v6", "read");
  expect(stub).toHaveBeenCalledTimes(1);
});
