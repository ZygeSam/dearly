import { databaseFetch } from "./resilient-fetch";
import "server-only";
import { DomainError } from "@/shared/domain/errors";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { readFile, readdir, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  migrateSchema,
  type Database,
  type Arguments as Args,
} from "../application/database";
const rpcArgs: Record<string, string[]> = {
  app_resend_v48: ["p_owner","p_id","p_limit","p_mode","p_hash"],
  app_signup_trials_v51: ["p_user", "p_guest"],
  app_referral_summary_v51: ["p_user"],
  app_checkout_v52: ["p_owner", "p_action", "p_id", "p_expected"],
  app_switch_v50: ["p_owner", "p_payload"],
  app_crypto_v49: ["p_action", "p_payload"],
  app_money_v43: ["p_action", "p_payload"],
  app_access_v28: ["p_owner"],
  app_publish_v28: [
    "p_owner",
    "p_id",
    "p_hash",
    "p_free_duration_seconds",
    "p_trial_limit",
    "p_trial_owner",
    "p_paid_only",
    "p_allow_debit",
  ],
  app_login_guard_v33: ["p_action", "p_payload"],
  app_management_v27: ["p_admin", "p_payload"],
  app_media_v26: ["p_action", "p_payload"],
  app_reveals_v25: ["p_action", "p_payload"],
  app_group_links_v35: ["p_action", "p_payload"],
  app_group_enterprise_v24: ["p_action", "p_payload"],
  app_exchange_v23: ["p_user", "p_payload"],
  app_finance_v23: ["p_admin", "p_payload"],
  app_admin_systems_v22: ["p_admin", "p_payload"],
  app_gamification_v21: ["p_action", "p_payload"],
  app_addons_v20: ["p_action", "p_payload"],
  app_referrals_v19: ["p_action", "p_payload"],
  app_risk_v18: ["p_action", "p_payload"],
  app_mail_images_v17: ["p_action", "p_payload"],
  app_catalogue_v9: ["p_market"],
  app_credit_usage_v9: ["p_owner", "p_limit", "p_trial_owner"],
  app_publish_letter_v14: [
    "p_owner",
    "p_id",
    "p_hash",
    "p_free_duration_seconds",
    "p_trial_limit",
    "p_trial_owner",
    "p_paid_only",
  ],
  app_publish_letter_v9: [
    "p_owner",
    "p_id",
    "p_hash",
    "p_free_duration_seconds",
    "p_trial_limit",
    "p_trial_owner",
  ],
  app_extend_v13: ["p_owner", "p_id", "p_days"],
  app_operations_v17: ["p_admin", "p_payload"],
  app_operations_v15: ["p_admin", "p_payload"],
  app_notifications_v15: ["p_action", "p_owner", "p_payload"],
  app_award_v13: ["p_admin", "p_payload"],
  app_admin_v12: ["p_action", "p_admin", "p_payload"],
  app_admin_v11: ["p_action", "p_admin", "p_payload"],
  app_response_v11: ["p_action", "p_owner", "p_payload"],
  app_wallet_v10: ["p_owner"],
  app_payment_v10: ["p_action", "p_owner", "p_payload"],
  app_payment_v9: ["p_action", "p_owner", "p_payload"],
  app_contact_labels_v38: ["p_admin", "p_payload"],
  app_support_v41: ["p_admin", "p_action", "p_data"],
  app_infrastructure_v39: ["p_admin"],
  app_console_v37: ["p_admin", "p_payload"],
  app_mail_routing_v36: ["p_action", "p_payload"],
  app_mail_v8: ["p_action", "p_payload"],
  app_letter_v5: ["p_action", "p_owner", "p_id", "p_payload"],
  app_trial_usage_v7: ["p_owner", "p_limit", "p_trial_owner"],
  app_publish_letter_v7: [
    "p_owner",
    "p_id",
    "p_hash",
    "p_free_duration_seconds",
    "p_trial_limit",
    "p_trial_owner",
  ],
  app_trial_usage_v5: ["p_owner", "p_limit"],
  app_publish_letter_v5: [
    "p_owner",
    "p_id",
    "p_hash",
    "p_free_duration_seconds",
    "p_trial_limit",
  ],
  app_claim_guest_v5: ["p_guest", "p_user", "p_action"],
  app_policy_v5: [],
  app_letter_v2: ["p_action", "p_owner", "p_id", "p_payload"],
  app_catalogue_v2: ["p_market"],
  app_payment_v2: ["p_action", "p_owner", "p_payload"],
  app_reaction_v2: ["p_hash", "p_actor", "p_reaction"],
  app_report_v2: ["p_hash", "p_reason", "p_details"],
  app_admin_v2: ["p_action", "p_admin", "p_payload"],
  app_policy_v2: [],
  app_policy_v3: [],
  app_policy_v4: [],
  app_account_session_v6: ["p_action", "p_hash", "p_user", "p_previous_hash"],
  app_account_session_v4: ["p_action", "p_hash", "p_user", "p_previous_hash"],
  app_claim_guest_v4: ["p_guest", "p_user", "p_action"],
  app_run_jobs_v4: ["p_limit"],
  app_publish_letter_v3: [
    "p_owner",
    "p_id",
    "p_hash",
    "p_free_duration_seconds",
  ],
  app_run_jobs_v2: ["p_limit"],
  app_rate: ["p_bucket", "p_limit", "p_window"],
  app_letter: ["p_action", "p_owner", "p_id", "p_payload"],
  app_payment: ["p_action", "p_owner", "p_payload"],
  app_event: ["p_action", "p_fingerprint", "p_event", "p_reference"],
  app_admin: ["p_action", "p_admin", "p_payload"],
  app_analytics: ["p_event", "p_properties"],
};
const g = globalThis as typeof globalThis & {
  dearlyDatabase?: Promise<PGlite>;
  dearlySupabase?: ReturnType<typeof newSupabaseClient>;
};
export const hasSupabase = () =>
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
export function supabaseAdmin() {
  if (!hasSupabase()) throw new Error("Database not configured");
  return (g.dearlySupabase ??= newSupabaseClient());
}
function newSupabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { retry: false },
      global: { fetch: databaseFetch },
    },
  );
}
export async function createLocalDb(directory?: string) {
  if (directory) await mkdir(path.dirname(directory), { recursive: true });
  const db = new PGlite(directory || "memory://");
  await db.waitReady;
  await db.exec(
    "create schema if not exists auth; create table if not exists auth.users(id uuid primary key); create table if not exists public.dearly_migrations(version text primary key)",
  );
  await db.exec(
    "alter table auth.users add column if not exists email text, add column if not exists email_confirmed_at timestamptz, add column if not exists banned_until timestamptz, add column if not exists deleted_at timestamptz, add column if not exists encrypted_password text, add column if not exists created_at timestamptz default now()",
  );
  await db.exec(
    "do $$ begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if; if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if; end $$",
  );
  const directoryPath = path.join(process.cwd(), "supabase/migrations");
  await migrateSchema(
    {
      async applied(version) {
        return (
          (
            await db.query(
              "select version from dearly_migrations where version=$1",
              [version],
            )
          ).rows.length > 0
        );
      },
      async apply(version, sql) {
        await db.transaction(async (tx) => {
          await tx.exec(sql);
          await tx.query("insert into dearly_migrations values ($1)", [
            version,
          ]);
        });
      },
    },
    await readdir(directoryPath),
    (file) => readFile(path.join(directoryPath, file), "utf8"),
  );
  // Only local/test data uses the approved seven-day staging policy.
  await db.exec(
    "insert into letter_policy_versions(version,max_chars,free_duration_days,effective_from) values(2,3000,7,'2026-01-02T00:00:00Z') on conflict(version) do nothing",
  );
  return db;
}
async function localDb() {
  if (process.env.NODE_ENV === "production")
    throw new Error("Production requires Supabase");
  return (g.dearlyDatabase ??= createLocalDb(
    process.env.DEARLY_DEV_DB || path.join(process.cwd(), ".dearly-data", "db"),
  ));
}
export async function rpcLocal<T>(
  db: PGlite,
  name: string,
  args: Args,
): Promise<T> {
  const keys = rpcArgs[name];
  if (!Object.hasOwn(rpcArgs, name) || !keys)
    throw new Error("Unsupported RPC");
  const params = keys.map((k) =>
    args[k] === undefined
      ? null
      : k === "p_payload" || k === "p_properties"
        ? JSON.stringify(args[k])
        : args[k],
  );
  const slots = keys.map((_, i) => "$" + (i + 1)).join(",");
  const result = await db.query<{ value: T }>(
    `select public.${name}(${slots}) as value`,
    params,
  );
  return result.rows[0].value;
}
const hosted: Database = {
  async rpc<T>(name: string, args: Args) {
    const { data, error } = await supabaseAdmin().rpc(name, args);
    if (error) {
      // Safe operator diagnostics, never serialize provider messages/details
      // (which can contain account or letter data).
      const errorCode = /^[A-Z0-9]{5,10}$/.test(error.code || "")
        ? error.code
        : "unknown";
      console.info(
        JSON.stringify({ event: "database_rpc_error", rpc: name, errorCode }),
      );
      if (
        /_v(?:[4-9]|[1-9][0-9]+)$/.test(name) &&
        ["PGRST202", "PGRST204", "42883", "42P01", "42703"].includes(error.code)
      )
        throw new DomainError("database_upgrade_required");
      if (["42501", "PGRST301", "PGRST302", "PGRST303"].includes(error.code))
        throw new DomainError("database_access_configuration");
      if (
        !error.code ||
        [
          "PGRST000",
          "PGRST001",
          "PGRST002",
          "PGRST003",
          "57014",
          "53300",
        ].includes(error.code)
      )
        throw new DomainError("service_unavailable");
      throw new Error("Database operation failed");
    }
    return data as T;
  },
};
const embedded: Database = {
  async rpc<T>(name: string, args: Args) {
    return rpcLocal<T>(await localDb(), name, args);
  },
};
export function selectDatabase(
  env: NodeJS.ProcessEnv,
  adapters: Record<string, Database>,
): Database {
  const hostedConfigured = Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY,
  );
  const id =
    env.DATABASE_PROVIDER || (hostedConfigured ? "supabase" : "pglite");
  if (
    !Object.hasOwn(adapters, id) ||
    (id === "supabase" && !hostedConfigured) ||
    (id === "pglite" &&
      (env.NODE_ENV === "production" ||
        env.APP_ENV === "production" ||
        env.NEXT_PUBLIC_SUPABASE_URL ||
        env.SUPABASE_SERVICE_ROLE_KEY))
  )
    throw new DomainError("database_access_configuration");
  return adapters[id];
}
export async function rpc<T>(name: string, args: Args): Promise<T> {
  if (!Object.hasOwn(rpcArgs, name)) throw Error("Unsupported RPC");
  return selectDatabase(process.env, {
    supabase: hosted,
    pglite: embedded,
  }).rpc<T>(name, args);
}

export type ReceiptRow = {
  funding_source?: "external" | "earnings";
  id: string;
  product_code: string;
  amount_minor: number;
  currency: string;
  status: string;
  credits: number;
  created_at: string;
  paid_at: string | null;
  duration_days: number | null;
  template_key: string;
};
// This projection excludes email, processor URLs, transaction IDs and private links.
export async function memberOrders(owner: string, offset: number) {
  if (
    !owner.startsWith("user:") ||
    owner.length <= 5 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new DomainError("sign_in_required");
  const fields =
    "id,product_code,amount_minor,currency,status,credits,created_at,paid_at,duration_days,template_key";
  if (
    selectDatabase(process.env, { supabase: hosted, pglite: embedded }) ===
    hosted
  ) {
    const query = (columns: string) =>
      supabaseAdmin()
        .from("purchases")
        .select(columns)
        .eq("owner_key", owner)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + 20)
        .overrideTypes<ReceiptRow[], { merge: false }>();
    const current = await query(fields + ",funding_source");
    const { data, error } =
      current.error?.code === "42703" ? await query(fields) : current;
    if (error) throw new DomainError("database_access_configuration");
    return data;
  }
  return (
    await (
      await localDb()
    ).query<ReceiptRow>(
      "select " +
        fields +
        ",funding_source from public.purchases where owner_key=$1 order by created_at desc,id desc limit 21 offset $2",
      [owner, offset],
    )
  ).rows;
}

export async function memberDisplayName(id: string, value?: string) {
  if (
    selectDatabase(process.env, { supabase: hosted, pglite: embedded }) ===
    hosted
  ) {
    const store = supabaseAdmin().from("profiles");
    const { data, error } = await (value === undefined
      ? store.select("display_name").eq("id", id).maybeSingle()
      : store
          .upsert({ id, display_name: value || null })
          .select("display_name")
          .single());
    if (error) throw new DomainError("database_access_configuration");
    return String(data?.display_name ?? "");
  }
  const db = await localDb();
  const { rows } = await db.query<{ display_name: string | null }>(
    value === undefined
      ? "select display_name from profiles where id=$1"
      : "insert into profiles(id,display_name) values($1,$2) on conflict(id) do update set display_name=excluded.display_name returning display_name",
    value === undefined ? [id] : [id, value || null],
  );
  return rows[0]?.display_name ?? "";
}

export async function memberOrderReference(userId: string, orderId: string) {
  const owner = "user:" + userId;
  let reference: string | undefined;
  if (
    selectDatabase(process.env, { supabase: hosted, pglite: embedded }) ===
    hosted
  ) {
    const { data, error } = await supabaseAdmin()
      .from("purchases")
      .select("paystack_reference")
      .eq("owner_key", owner)
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw new DomainError("database_access_configuration");
    reference = data?.paystack_reference;
  } else {
    const { rows } = await (
      await localDb()
    ).query<{ paystack_reference: string }>(
      "select paystack_reference from purchases where owner_key=$1 and id=$2",
      [owner, orderId],
    );
    reference = rows[0]?.paystack_reference;
  }
  if (!reference) throw new DomainError("not_found");
  return reference;
}
// Input is the already owner-filtered page from the letter repository.
export async function usedExtensions(ids: string[]) {
  if (!ids.length) return new Set<string>();
  if (
    selectDatabase(process.env, { supabase: hosted, pglite: embedded }) ===
    hosted
  ) {
    const { data, error } = await supabaseAdmin()
      .from("point_uses")
      .select("letter_id")
      .eq("kind", "extension")
      .in("letter_id", ids);
    if (error) throw new DomainError("database_access_configuration");
    return new Set<string>(data.map((row) => row.letter_id));
  }
  const { rows } = await (
    await localDb()
  ).query<{ letter_id: string }>(
    "select letter_id from point_uses where kind='extension' and letter_id=any($1::uuid[])",
    [ids],
  );
  return new Set(rows.map((row) => row.letter_id));
}
