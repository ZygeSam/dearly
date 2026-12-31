import { groupNoteKey } from "@/composition/group-enterprise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import type { AdminGroupEnterpriseStats } from "@/modules/group-enterprise/public";

let db: Awaited<ReturnType<typeof createLocalDb>>;
const adminId = randomUUID();
const organiserId = randomUUID();
const managerId = randomUUID();
const outsiderId = randomUUID();

const geRpc = <T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
) =>
  rpcLocal<T>(db, "app_group_enterprise_v24", {
    p_action: action,
    p_payload: payload,
  });

beforeAll(async () => {
  db = await createLocalDb();
  for (const [i, id] of [adminId, organiserId, managerId, outsiderId].entries()) {
    await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
      [id, `ge-${i}@example.invalid`],
    );
  }
  await db.query(
    "insert into public.admin_roles(user_id,role) values($1,'super_admin')",
    [adminId],
  );
});

afterAll(async () => {
  await db?.close();
});

describe("PRD §15 Group Appreciation & Enterprise Campaigns (024)", () => {
  it("runs group creation, contributor cap/dedupe, organiser moderation, and collective publish", async () => {
    const inviteHash = "inv-" + randomUUID().replaceAll("-", "");
    const publicHash = "pub-" + randomUUID().replaceAll("-", "");

    const created = await geRpc<{ id: string }>("group_create", {
      userId: organiserId,
      title: "Thank you Coach",
      recipientName: "Coach Sam",
      occasion: "gratitude",
      template: "wax-seal",
      inviteHash,
      contributorCap: 2,
      moderationRequired: true,
    });
    expect(created.id).toBeTruthy();

    // Cannot publish with 0 approved contributions.
    const earlyPub = await geRpc("group_publish", {
      userId: organiserId,
      groupId: created.id,
      publicHash,
    });
    expect(earlyPub.error).toBe("no_approved_contributions");

    // One browser can sign distinct notes. Repeat submissions and excess notes are rejected.
    const c1 = await geRpc<{ id: string; visibility: string }>("group_contribute", {
      inviteHash,
      actorHash: groupNoteKey("browser", "Alex", "Best season ever!"),
      displayName: "Alex",
      message: "Best season ever!",
    });
    expect(c1.visibility).toBe("pending");

    const dup = await geRpc("group_contribute", {
      inviteHash,
      actorHash: groupNoteKey("browser", "Alex", "Best season ever!"),
      displayName: "Alex",
      message: "Best season ever!",
    });
    expect(dup.error).toBe("already_contributed");

    const c2 = await geRpc<{ id: string }>("group_contribute", {
      inviteHash,
      actorHash: groupNoteKey("browser", "Alex", "Another memory"),
      displayName: "Alex",
      message: "Another memory",
    });

    const capped = await geRpc("group_contribute", {
      inviteHash,
      actorHash: "actor-3",
      displayName: "Taylor",
      message: "Too late",
    });
    expect(capped.error).toBe("contributor_cap_reached");

    // Organiser approves c1, hides c2, then publishes.
    await geRpc("group_moderate", {
      userId: organiserId,
      contributionId: c1.id,
      visibility: "approved",
    });
    await geRpc("group_moderate", {
      userId: organiserId,
      contributionId: c2.id,
      visibility: "hidden",
    });

    const links=(action:string,payload:object={})=>rpcLocal<Record<string,unknown>>(db,"app_group_links_v35",{p_action:action,p_payload:{userId:organiserId,groupId:created.id,linkNonce:randomUUID(),...payload}});
    const nonce=randomUUID();
    const pub = await links("group_publish", {
      linkNonce:nonce,
      userId: organiserId,
      groupId: created.id,
      publicHash,
    });
    expect(pub.ok).toBe(true);

    // Public read returns only approved contributions.
    const read = await geRpc<{
      title: string;
      contributions: Array<{ displayName: string }>;
    }>("group_public_read", { publicHash });
    expect(read.title).toBe("Thank you Coach");
    expect(read.contributions).toEqual([
      expect.objectContaining({ displayName: "Alex" }),
    ]);
    expect(await links("group_detail")).toMatchObject({linkNonce:nonce,linkHash:publicHash});
    expect(await links("group_unpublish",{userId:outsiderId})).toHaveProperty("error");
    expect(await links("group_unpublish",{inviteHash:"newinvite"})).toHaveProperty("ok",true);
    expect(await geRpc("group_public_read",{publicHash})).toHaveProperty("error");
    expect(await links("group_detail")).toHaveProperty("linkHash","newinvite");
    expect(await links("group_publish",{publicHash:"next-public"})).toHaveProperty("ok",true);

  });

  it("enforces organisation roles, suppression lists, bulk import, and admin summary", async () => {
    const org = await geRpc<{ id: string }>("org_create", {
      userId: organiserId,
      name: "Acme Corp",
      slug: "acme-corp",
      brandColor: "#15483b",
      retentionDays: 90,
    });
    expect(org.id).toBeTruthy();

    // Outsider cannot create campaign.
    const denied = await geRpc("campaign_create", {
      userId: outsiderId,
      orgId: org.id,
      title: "Unauthorized",
      senderName: "Hacker",
    });
    expect(denied.error).toBe("forbidden");

    // Owner grants campaign_manager role to managerId.
    const add = await geRpc("org_add_member", {
      userId: organiserId,
      orgId: org.id,
      targetUserId: managerId,
      role: "campaign_manager",
    });
    expect(add.ok).toBe(true);

    // Add suppression for hash-2.
    await geRpc("org_suppress", {
      userId: managerId,
      orgId: org.id,
      emailHash: "hash-2",
      reason: "opted_out",
    });

    const camp = await geRpc<{ id: string }>("campaign_create", {
      userId: managerId,
      orgId: org.id,
      title: "Year-End Gratitude",
      senderName: "Acme Leadership",
    });
    expect(camp.id).toBeTruthy();

    const imported = await geRpc<{
      inserted: number;
      suppressed: number;
      skipped: number;
    }>("campaign_import", {
      userId: managerId,
      campaignId: camp.id,
      recipients: [
        {
          name: "User 1",
          recipientHash: "hash-1",
          consentBasis: "consent",
          note: "Thanks",
          tokenHash: "tok-1",
        },
        {
          name: "User 2",
          recipientHash: "hash-2",
          consentBasis: "consent",
          note: "Suppressed",
          tokenHash: "tok-2",
        },
        {
          name: "User 1 Dup",
          recipientHash: "hash-1",
          consentBasis: "consent",
          note: "Dup",
          tokenHash: "tok-3",
        },
      ],
    });
    expect(imported).toEqual({ inserted: 1, suppressed: 1, skipped: 1 });

    const launched = await geRpc("campaign_launch", {
      userId: managerId,
      campaignId: camp.id,
    });
    expect(launched.ok).toBe(true);

    // Admin summary & RBAC.
    const nonAdmin = await geRpc("admin_summary", { admin: outsiderId, days: 30 });
    expect(nonAdmin.error).toBe("admin_required");

    const summary = await geRpc<AdminGroupEnterpriseStats>("admin_summary", {
      admin: adminId,
      days: 30,
    });
    expect(summary.groups.published).toBe(1);
    expect(summary.groups.contributionsApproved).toBe(1);
    expect(summary.enterprise.organisations).toBe(1);
    expect(summary.enterprise.recipientsSent).toBe(1);
    expect(summary.enterprise.recipientsSuppressed).toBe(1);

    await expect(
      db.exec("set role anon; select public.app_group_enterprise_v24('admin_summary','{}')"),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.exec("set role authenticated; select * from public.campaign_recipients"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
