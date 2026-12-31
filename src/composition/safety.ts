import "server-only";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import type { NextRequest, NextResponse } from "next/server";
import { equal, hmac, sha } from "@/shared/infrastructure/crypto";
import { DomainError } from "@/shared/domain/errors";
import { guestSecret } from "@/modules/identity/infrastructure/guest-session";
import {
  extractSubnetPrefix,
  normalizeEmailForRisk,
  type RiskEvaluation,
  type RiskEventType,
} from "@/modules/safety/public";
import { riskRepository } from "@/modules/safety/infrastructure/repository";

const deviceCookie = "dearly_device";
const devicePattern = /^[A-Za-z0-9_-]{43}$/;

export function riskChecksEnabled() {
  return process.env.RISK_CHECKS_ENABLED !== "false";
}

export function riskBlockEnabled() {
  return process.env.RISK_BLOCK_ENABLED !== "false";
}

export async function resolveDevice(req: NextRequest, issue = true) {
  const key = await guestSecret();
  const raw = req.cookies.get(deviceCookie)?.value;
  if (raw) {
    const parts = raw.split(".");
    if (
      parts.length === 2 &&
      devicePattern.test(parts[0]) &&
      equal(parts[1], hmac(key, "device:" + parts[0]))
    ) {
      return { hash: sha("device:" + parts[0]), cookie: null };
    }
  }
  if (!issue) return { hash: null, cookie: null };
  const id = randomBytes(32).toString("base64url");
  const signed = id + "." + hmac(key, "device:" + id);
  return { hash: sha("device:" + id), cookie: signed };
}

export function setDevice(res: NextResponse, value: string | null) {
  if (value) {
    res.cookies.set(deviceCookie, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export async function buildRiskContext(
  req: NextRequest,
  eventType: RiskEventType,
  actorKey: string,
  options: {
    email?: string;
    targetKey?: string;
    issueDevice?: boolean;
  } = {},
) {
  const key = await guestSecret();
  const device = await resolveDevice(req, options.issueDevice ?? true);
  const ipHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
  const rawIp = ipHeader ? req.headers.get(ipHeader)?.trim() : undefined;
  const validIp = rawIp && isIP(rawIp) ? rawIp : null;
  const subnet = validIp ? extractSubnetPrefix(validIp) : null;
  const ua = req.headers.get("user-agent")?.trim().slice(0, 200) || "";
  const lang = req.headers.get("accept-language")?.trim().slice(0, 40) || "";
  const uaHash =
    ua || lang ? hmac(key, "risk-ua:" + ua + "|" + lang) : null;
  const emailHash = options.email
    ? hmac(key, "risk-email:" + normalizeEmailForRisk(options.email))
    : null;
  return {
    deviceCookie: device.cookie,
    signal: {
      eventType,
      actorKey,
      deviceHash: device.hash,
      ipHash: validIp ? hmac(key, "risk-ip:" + validIp) : null,
      subnetHash: subnet ? hmac(key, "risk-subnet:" + subnet) : null,
      uaHash,
      emailHash,
      targetKey: options.targetKey ?? null,
      enforce: riskBlockEnabled(),
    },
  };
}

/**
 * Evaluates a risk signal, records it (hashed only), and throws on block/challenge
 * when enforcement is enabled. Returns the device cookie value (if newly issued).
 */
export async function checkRisk(
  req: NextRequest,
  eventType: RiskEventType,
  actorKey: string,
  options: {
    email?: string;
    targetKey?: string;
    issueDevice?: boolean;
    failClosed?: boolean;
  } = {},
): Promise<{ deviceCookie: string | null; evaluation: RiskEvaluation | null }> {
  if (!riskChecksEnabled()) return { deviceCookie: null, evaluation: null };
  const ctx = await buildRiskContext(req, eventType, actorKey, options);
  let evaluation: RiskEvaluation;
  try {
    evaluation = await riskRepository.evaluate(ctx.signal);
  } catch (err) {
    if (options.failClosed) throw err;
    console.info(
      JSON.stringify({
        event: "risk_check_unavailable",
        eventType,
        errorCode:
          err instanceof DomainError ? err.code : "service_unavailable",
      }),
    );
    return { deviceCookie: ctx.deviceCookie, evaluation: null };
  }
  if (evaluation.decision === "block") throw new DomainError("fraud_blocked");
  if (evaluation.decision === "challenge")
    throw new DomainError("risk_challenge_required");
  return { deviceCookie: ctx.deviceCookie, evaluation };
}

export const riskAdmin = {
  summary: riskRepository.summary,
  review: riskRepository.review,
  cleanup: riskRepository.cleanup,
};
