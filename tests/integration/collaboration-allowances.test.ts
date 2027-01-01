import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createLocalDb, rpcLocal } from "@/shared/infrastructure/database";
import { memberships } from "@/shared/domain/offers";
it("counts first sends, rolls back overages, renews by plan month and preserves lifetime trials", async () => {
  const db = await createLocalDb();
  try {
    for (const [index, p] of memberships.entries()) {
      const userId = randomUUID();
      await db.query(
        "insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())",
        [userId, userId + "@example.invalid"],
      );
      const call = (p_action: string, data: object = {}) =>
        rpcLocal<Record<string, unknown>>(db, "app_group_enterprise_v24", {
          p_action,
          p_payload: { userId, ...data },
        });
      const org = await call("org_create", {
        name: "Acme Corp",
        slug: "acme-" + index,
        brandColor: "#15483b",
        retentionDays: 90,
      });
      const campaign = async () => {
        const c = await call("campaign_create", {
          orgId: org.id,
          title: "Gratitude",
          senderName: "Staff",
        });
        return call("campaign_launch", { campaignId: c.id });
      };
      const group = async () => {
        const inviteHash = randomUUID();
        const g = await call("group_create", {
          title: "Thank you",
          recipientName: "Ada",
          inviteHash,
          moderationRequired: false,
        });
        await call("group_contribute", {
          inviteHash,
          actorHash: randomUUID(),
          displayName: "Ben",
          message: "Great job!",
        });
        return call("group_publish", {
          groupId: g.id,
          publicHash: randomUUID(),
        });
      };
      expect(await group()).toMatchObject({ ok: true });
      expect(await group()).toMatchObject({
        error: "collaboration_trial_used",
      });
      expect(await campaign()).toMatchObject({ ok: true });
      expect(await campaign()).toMatchObject({
        error: "collaboration_trial_used",
      });
      const usd = index !== 1;
      await db.query(
        "insert into purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,credits,duration_days,status) select $1,code,'wax-seal'," +
          (usd ? "usd,'USD'" : "ngn,'NGN'") +
          ",$2,gen_random_uuid(),1,90,'pending' from membership_offers where code=$3",
        ["user:" + userId, userId, "plan-" + p.name.toLowerCase() + "-quarter"],
      );
      await db.query(
        "update purchases set status='paid',paid_at=now() where paystack_reference=$1",
        [userId],
      );
      expect(await call("group_list")).toMatchObject({
        allowance: { remaining: p.groups },
      });
      expect(await call("org_list")).toMatchObject({
        allowance: { remaining: p.enterprise },
      });
      if (!index) {
        for (let i = 0; i < p.groups; i++)
          expect(await group()).toMatchObject({ ok: true });
        expect(await group()).toMatchObject({ error: "collaboration_limit" });
        expect(await campaign()).toMatchObject({ ok: true });
        expect(await campaign()).toMatchObject({
          error: "collaboration_limit",
        });
        expect(
          (
            await db.query(
              "select count(*)::int n from enterprise_campaigns where status='active'",
            )
          ).rows[0],
        ).toEqual({ n: 2 });
        await db.query(
          "update purchases set paid_at=now()-interval '32 days' where paystack_reference=$1",
          [userId],
        );
        expect(await call("group_list")).toMatchObject({
          allowance: { remaining: 2 },
        });
        await db.query(
          "update purchases set paid_at=now()-interval '4 months' where paystack_reference=$1",
          [userId],
        );
        expect(await call("org_list")).toMatchObject({
          allowance: { remaining: 0 },
        });
      }
    }
  } finally {
    await db.close();
  }
}, 30000);
