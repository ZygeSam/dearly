import { describe, expect, it, vi } from "vitest";
import {
  createResponseAlertService,
  normalizeTrackingOrigin,
  validPushEndpoint,
  type EmailProvider,
  type PushProvider,
  type ResponseAlertQueue,
} from "@/modules/notifications/public";

const validSub = {
  endpoint: "https://fcm.googleapis.com/fcm/send/fixture",
  keys: { auth: "a".repeat(22), p256dh: "b".repeat(87) },
};

describe("notifications interfaces & separation of concerns", () => {
  it("normalizes tracking origins cleanly including trailing slashes and rejects insecure URLs", () => {
    expect(
      normalizeTrackingOrigin("https://dearly.example/", "production", "production"),
    ).toBe("https://dearly.example");
    expect(
      normalizeTrackingOrigin("http://127.0.0.1:3000", "development", undefined),
    ).toBe("http://127.0.0.1:3000");
    expect(
      normalizeTrackingOrigin("http://dearly.example", "production", "production"),
    ).toBeNull();
    expect(
      normalizeTrackingOrigin("https://dearly.example/subpath", "production", "production"),
    ).toBeNull();
    expect(
      normalizeTrackingOrigin("https://dearly.example?x=1", "production", "production"),
    ).toBeNull();
  });

  it("validates allowed push service origins", () => {
    expect(validPushEndpoint(validSub.endpoint)).toBe(true);
    expect(validPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(validPushEndpoint("https://evil.example/push")).toBe(false);
    expect(validPushEndpoint("http://fcm.googleapis.com/fcm/send/x")).toBe(false);
  });

  it("auto-unsubscribes dead (gone) devices during testDevice", async () => {
    const deviceAction = vi.fn(async (action: string) => ({
      subscribed: action === "status",
      testInbox: false,
      mailLive: false,
    }));
    const queue: ResponseAlertQueue = {
      deviceAction,
      claim: vi.fn(),
      finish: vi.fn(),
    };
    const push: PushProvider = {
      publicKey: "pk",
      configured: true,
      send: vi.fn(async () => "gone" as const),
    };
    const service = createResponseAlertService({
      queue,
      push,
      email: null,
      enabled: () => true,
      testInbox: undefined,
      generateId: () => "test-uuid",
    });

    await expect(service.testDevice("user:1", validSub)).rejects.toMatchObject({
      code: "not_found",
    });
    expect(deviceAction).toHaveBeenCalledWith("unsubscribe", "user:1", {
      endpoint: validSub.endpoint,
    });
  });

  it("falls back to EmailProvider port when no push subscription exists", async () => {
    const finish = vi.fn(async () => ({ saved: true }));
    const queue: ResponseAlertQueue = {
      deviceAction: vi.fn(),
      claim: vi
        .fn()
        .mockResolvedValueOnce({
          id: "job-1",
          lease: "lease-1",
          email: "member@example.org",
          subscription: null,
        })
        .mockResolvedValueOnce(null),
      finish,
    };
    const push: PushProvider = {
      publicKey: null,
      configured: false,
      send: vi.fn(),
    };
    const email: EmailProvider = {
      send: vi.fn(async () => ({ providerMessageId: "msg-1" })),
    };
    const service = createResponseAlertService({
      queue,
      push,
      email,
      enabled: () => true,
      testInbox: "member@example.org",
      generateId: () => "gen-id",
    });

    const stats = await service.deliverResponses();
    expect(stats).toEqual({ accepted: 1, retry: 0, gone: 0, skipped: 0, stale: 0 });
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledWith({
      id: "job-1",
      lease: "lease-1",
      state: "accepted",
    });
  });
});
