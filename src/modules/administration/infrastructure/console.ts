import { requireTrialLimit } from "@/shared/infrastructure/trial-limit";
import "server-only";
import { rpc, supabaseAdmin } from "@/shared/infrastructure/database";
import { DomainError, requireResult } from "@/shared/domain/errors";
import { hmac } from "@/shared/infrastructure/crypto";
import { mailbox } from "@/lib/form-input";
import { guestSecret } from "@/modules/identity/infrastructure/guest-session";
export async function consoleCall<T = unknown>(
  p_admin: string | null,
  p_payload: object,
) {
  return requireResult(await rpc<T>("app_console_v37", { p_admin, p_payload }));
}
export async function consoleRows(
  actor: string,
  section: string,
  days: number,
  page: number,
) {
  const result = await consoleCall<{ rows: Record<string, unknown>[] }>(actor, {
    section,
    ...(section === "members"
      ? { trialLimit: requireTrialLimit("user:" + actor) }
      : {}),
    days,
    page,
  });
  if (section === "members") {
    const secret = await guestSecret();
    const keys = result.rows.map((r) =>
      hmac(secret, "auth-email:" + mailbox(String(r.email))),
    );
    const locks = await consoleCall<Record<string, string>>(actor, {
      section: "locks",
      keys,
    });
    result.rows.forEach((row, i) => {
      row.locked_until = locks[keys[i]] || null;
      row.login_status =
        row.status === "Blocked"
          ? "Disabled"
          : row.locked_until
            ? "Locked"
            : "Available";
    });
  }
  return result;
}
export async function memberAccess(
  actor: string,
  change: { user: string; block: boolean; reason: string },
) {
  await consoleCall(actor, { ...change, section: "authorize_access" });
  if (
    process.env.ADMIN_ALLOWLIST?.split(",").some(
      (id) => id.trim() === change.user,
    )
  )
    throw new DomainError("forbidden");
  const { data, error } = await supabaseAdmin().auth.admin.updateUserById(
    change.user,
    { ban_duration: change.block ? "876000h" : "none" },
  );
  if (error || !data.user || data.user.id !== change.user)
    throw new DomainError("auth_provider_unavailable");
  return consoleCall(actor, { ...change, section: "access_done" });
}

export async function identifiedReport(actor: string, report: unknown) {
  if (!report || typeof report !== "object") return report;
  const data = report as Record<string, Record<string, unknown>[]>;
  const keys = {
    letters: "id",
    purchases: "id",
    ambassadors: "user_id",
    payouts: "ambassador_user_id",
  };
  const ids = (k: keyof typeof keys) =>
    (data[k] ?? []).map((row) => row[keys[k]]).filter(Boolean);
  const p_payload = {
    letters: ids("letters"),
    purchases: ids("purchases"),
    ambassadors: [...ids("ambassadors"), ...ids("payouts")],
  };
  if (!Object.values(p_payload).some((arr) => arr.length)) return report;
  const labels = await rpc<Record<string, string>>("app_contact_labels_v38", {
    p_admin: actor,
    p_payload,
  });
  for (const [k, field] of Object.entries(keys)) {
    for (const row of data[k] ?? [])
      row.member_email = labels[String(row[field])] ?? null;
  }
  return report;
}

export async function infrastructureReport(p_admin: string) {
  return requireResult(
    await rpc<Record<string, unknown>>("app_infrastructure_v39", { p_admin }),
  );
}

export async function supportCall(
  p_admin: string | null,
  p_action: string,
  p_data: object,
) {
  return requireResult(
    await rpc<Record<string, unknown>>("app_support_v41", {
      p_admin,
      p_action,
      p_data,
    }),
  );
}
