import { checkTransfers } from "@/composition/banking";
import { consoleCall } from "@/composition/admin";
import { clearExpiredImages } from "@/composition/mail-images";
import { deliverResponses } from "@/composition/response-alerts";
import { processMail } from "@/composition/notifications";
import { riskAdmin } from "@/composition/safety";
import { referrals, referralsEnabled } from "@/composition/referrals";
import { api, reply } from "@/lib/http";
import { ApiError, equal } from "@/lib/security";
import { lifecycle } from "@/composition/lifecycle";
export const POST = api(async (req) => {
  if (req.method === "HEAD") throw new ApiError(405, "unauthorized");
  const secret =
    req.method === "GET" ? process.env.CRON_SECRET : process.env.JOBS_SECRET;
  if (!secret || secret.length < 32) throw new ApiError(503, "not_configured");
  if (!equal(req.headers.get("authorization") || "", "Bearer " + secret))
    throw new ApiError(401, "unauthorized");
  const stats = await lifecycle.run();

  const [
    responses,
    mail,
    cleanup,
    riskCleanup,
    referralMaturity,
    networkCleanup,
    transfers,
  ] = await Promise.allSettled([
    deliverResponses(),
    processMail?.(),
    clearExpiredImages(),
    riskAdmin.cleanup(),
    referralsEnabled() ? referrals.mature() : Promise.resolve(null),
    consoleCall(null, { section: "cleanup" }),
    checkTransfers(),
  ]);
  const failed =
    networkCleanup.status === "rejected" ||
    transfers.status === "rejected" ||
    responses.status === "rejected" ||
    mail.status === "rejected" ||
    (mail.value?.statusUnavailable ?? 0) > 0 ||
    (mail.value?.sendErrors ?? 0) > 0 ||
    cleanup.status === "rejected" ||
    riskCleanup.status === "rejected" ||
    referralMaturity.status === "rejected";
  return reply(
    {
      ...stats,
      transfers:
        transfers.status === "fulfilled"
          ? transfers.value
          : { unavailable: true },
      responseAlerts:
        responses.status === "fulfilled"
          ? responses.value
          : { unavailable: true },
      mail: mail.status === "fulfilled" ? mail.value : { unavailable: true },
      riskCleanup:
        riskCleanup.status === "fulfilled"
          ? riskCleanup.value
          : { unavailable: true },
      referrals:
        referralMaturity.status === "fulfilled"
          ? referralMaturity.value
          : { unavailable: true },
    },
    failed ? 503 : 200,
  );
});

export const GET = POST;
