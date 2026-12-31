import { it, expect } from "vitest";
import { resendEmail } from "@/modules/notifications/infrastructure/resend";

const run = process.env.DEARLY_DELIVERY_TEST;
it.skipIf(!run)(
  "sends one labelled test to the configured Resend test inbox",
  async () => {
    const {
      RESEND_API_KEY,
      RESEND_TEST_INBOX,
      EMAIL_PROVIDER,
      EMAIL_FROM,
      APP_ENV,
    } = process.env;
    const to = RESEND_TEST_INBOX?.trim();
    if (
      !run ||
      !/^dearly-[a-z0-9-]{12,60}$/.test(run) ||
      APP_ENV === "production" ||
      !RESEND_API_KEY ||
      !EMAIL_FROM ||
      EMAIL_PROVIDER !== "resend" ||
      !to ||
      !/^[^@,;<>\s]+@[^@,;<>\s]+\.[^@,;<>\s]+$/.test(to)
    )
      throw Error("Single test inbox required");
    const mail = resendEmail(
      RESEND_API_KEY,
      EMAIL_FROM,
      async (url, init) => {
        const result = await fetch(url, init);
        if (!result.ok)
          console.log("Resend", init?.method || "GET", result.status);
        return result;
      },
      process.env.RESEND_STATUS_API_KEY || RESEND_API_KEY,
    );
    const { providerMessageId } = await mail.send({
      id: run,
      to,
      subject: "Dearly delivery test",
      text: "This is the requested one-time Dearly email delivery test. No letter, payment or account change was made. No action is needed.",
    });
    console.log("Accepted by Resend");
    let status;
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      status = await mail.status(providerMessageId);
      if (status !== "pending") break;
    }
    expect(status).toBe("delivered");
  },
  120000,
);
