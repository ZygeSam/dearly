import "server-only";
import { randomUUID } from "node:crypto";
import { rpc } from "@/shared/infrastructure/database";
import { DomainError, requireResult } from "@/shared/domain/errors";
export async function guard(action: string, bucket: string, ticket?: string) {
  return requireResult(
    await rpc("app_login_guard_v33", {
      p_action: action,
      p_payload: { bucket, ticket },
    }),
  );
}
export async function protectedLogin<T>(bucket: string, run: () => Promise<T>) {
  const ticket = randomUUID();
  await guard("begin", bucket, ticket);
  let result: T;
  try {
    result = await run();
  } catch (e) {
    await guard(
      e instanceof DomainError && e.code === "invalid_credentials"
        ? "fail"
        : "cancel",
      bucket,
      ticket,
    );
    throw e;
  }
  await guard("success", bucket, ticket);
  return result;
}
