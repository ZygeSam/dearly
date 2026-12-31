// Only repeat reads. A missing response is not evidence a write failed.
export function repeatable(input: RequestInfo | URL, init?: RequestInit) {
  const method = (
    init?.method ?? (input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  const path = new URL(input instanceof Request ? input.url : input).pathname;
  if (!path.startsWith("/rest/v1/")) return false;
  if (method === "GET" || method === "HEAD") return true;
  if (method !== "POST" || typeof init?.body !== "string") return false;
  const rpc = path.split("/rpc/")[1];
  if (
    [
      "app_catalogue_v9",
      "app_catalogue_v2",
      "app_wallet_v10",
      "app_credit_usage_v9",
      "app_admin_systems_v22",
    ].includes(rpc)
  )
    return true;
  try {
    const action = JSON.parse(init.body).p_action;
    return (
      (rpc === "app_account_session_v6" && action === "read") ||
      (rpc === "app_reveals_v25" &&
        ["catalogue", "get_by_token_hash"].includes(action)) ||
      (rpc === "app_referrals_v19" && action === "summary")
    );
  } catch {
    return false;
  }
}
export async function databaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  const safe = repeatable(input, init);
  const parent = init?.signal;
  for (let i = 0; ; i++) {
    const deadline = AbortSignal.timeout(safe ? 5000 : 12000);
    try {
      const response = await fetch(input, {
        ...init,
        cache: "no-store",
        signal: parent ? AbortSignal.any([parent, deadline]) : deadline,
      });
      if (!safe || i === 1 || ![502, 503, 504].includes(response.status))
        return response;
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      if (!safe || i === 1 || parent?.aborted) throw error;
    }
    await new Promise((r) => setTimeout(r, 180 + Math.random() * 220));
    parent?.throwIfAborted();
  }
}
