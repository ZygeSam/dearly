import { createClient } from "@supabase/supabase-js";
import "server-only";
import {
  hasSupabase,
  supabaseAdmin,
  rpc,
} from "@/shared/infrastructure/database";
import { DomainError, requireResult } from "@/shared/domain/errors";
import type { NextRequest } from "next/server";
export async function adminPassword(email: string, password: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    allow = process.env.ADMIN_ALLOWLIST;
  if (!url || !key || !allow) throw new DomainError("not_configured");
  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        }),
    },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (error?.status === 429) throw new DomainError("rate_limited");
  if (error && (!error.status || error.status >= 500))
    throw new DomainError("auth_provider_unavailable");
  if (error || !data.session || !data.user?.email_confirmed_at)
    throw new DomainError("invalid_credentials");
  if (
    !allow
      .split(",")
      .map((s) => s.trim())
      .includes(data.user.id)
  ) {
    await client.auth.signOut({ scope: "local" });
    throw new DomainError("admin_required");
  }
  return {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  };
}
export async function requireAdmin(req: NextRequest) {
  if (!hasSupabase() || !process.env.ADMIN_ALLOWLIST)
    throw new DomainError("not_configured");
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) throw new DomainError("sign_in_required");
  const { data, error } = await supabaseAdmin().auth.getUser(token);
  if (
    error ||
    !data.user ||
    !process.env.ADMIN_ALLOWLIST.split(",")
      .map((s) => s.trim())
      .includes(data.user.id)
  )
    throw new DomainError("admin_required");
  // getUser verifies the JWT before inspecting its assurance level.
  const claims = JSON.parse(
    Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
  );
  if (claims.aal !== "aal2") throw new DomainError("mfa_required");
  return data.user.id;
}

export const adminOperations = {
  management: async (p_admin: string, p_payload: { op: string }) => {
    if (p_payload.op === "lockout" || p_payload.op === "controls") {
      const policy = requireResult(
        await rpc("app_login_guard_v33", {
          p_action: p_payload.op === "lockout" ? "configure" : "policy",
          p_payload: { ...p_payload, admin: p_admin },
        }),
      );
      const controls = requireResult(
        await rpc<Record<string, unknown>>("app_management_v27", {
          p_admin,
          p_payload: { ...p_payload, op: "controls" },
        }),
      );
      return { ...controls, policy };
    }
    return rpc("app_management_v27", { p_admin, p_payload }).then(
      requireResult,
    );
  },
  finance: (p_admin: string, p_payload: object) =>
    rpc("app_finance_v23", { p_admin, p_payload }).then(requireResult),
  systems: (p_admin: string, p_payload: object) =>
    rpc("app_admin_systems_v22", { p_admin, p_payload }).then(requireResult),
  award: (p_admin: string, p_payload: object) =>
    rpc("app_award_v13", { p_admin, p_payload }).then(requireResult),
  action: (p_action: string, p_admin: string, p_payload: object) =>
    rpc(
      process.env.PRICING_ADMIN_ENABLED === "true"
        ? "app_admin_v12"
        : process.env.PRIVATE_RESPONSES_ENABLED === "true"
          ? "app_admin_v11"
          : "app_admin_v2",
      { p_action, p_admin, p_payload },
    ).then(requireResult),
};

export const operations = (p_admin: string, p_payload: object) =>
  rpc(
    process.env.MAIL_IMAGE_LOADS_ENABLED === "true"
      ? "app_operations_v17"
      : "app_operations_v15",
    { p_admin, p_payload },
  ).then(requireResult);
