import type { createLocalDb } from "@/shared/infrastructure/database";
export async function paidMember(
  db: Awaited<ReturnType<typeof createLocalDb>>,
  user: string,
) {
  await db.query(
    "insert into purchases(owner_key,product_code,template_key,amount_minor,currency,paystack_reference,idempotency_key,credits,duration_days,status,paid_at) values($1,'plan-basic-month','wax-seal',150000,'NGN','member-'||gen_random_uuid(),gen_random_uuid(),1,30,'paid',now())",
    ["user:" + user],
  );
}
