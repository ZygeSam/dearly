import { test, expect } from "@playwright/test";
test("response notifications keep private content out of previews and open only the inbox", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const worker = context
    .serviceWorkers()
    .find((w) => new URL(w.url()).pathname === "/sw.js");
  expect(worker).toBeTruthy();
  const result = await worker!.evaluate(async () => {
    // Capture the last step in this isolated context. No OS notification or external push.
    const scope = globalThis as unknown as {
      registration: {
        showNotification: (
          title: string,
          opts: NotificationOptions,
        ) => Promise<void>;
      };
      clients: { openWindow: (url: string) => Promise<void> };
    };
    const calls: { title: string; opts: NotificationOptions }[] = [];
    const opened: string[] = [];
    let closed = 0;
    const show = scope.registration.showNotification;
    const open = scope.clients.openWindow;
    const id = "a6255de1-45ab-4b48-9a70-5c37ad542551";
    const fire = async (type: string, fields: object) => {
      const pending: Promise<unknown>[] = [];
      const event = Object.assign(new Event(type), fields, {
        waitUntil: (p: Promise<unknown>) => pending.push(p),
      });
      globalThis.dispatchEvent(event);
      await Promise.all(pending);
    };
    try {
      scope.registration.showNotification = async (title, opts) => {
        calls.push({ title, opts });
      };
      scope.clients.openWindow = async (url) => {
        opened.push(url);
      };
      await fire("push", {
        data: {
          json: () => {
            throw Error("broken");
          },
        },
      });
      await fire("push", {
        data: { json: () => ({ id: "private@example.org" }) },
      });
      await fire("push", {});
      for (let i = 0; i < 2; i++)
        await fire("push", {
          data: {
            json: () => ({
              id,
              body: "private text",
              name: "Amara",
              url: "/open/private",
            }),
          },
        });
      await fire("notificationclick", {
        notification: {
          close: () => {
            closed++;
          },
          data: { url: "/open/private" },
        },
      });
      return { calls, opened, closed };
    } finally {
      scope.registration.showNotification = show;
      scope.clients.openWindow = open;
    }
  });
  expect(result.calls).toHaveLength(2);
  expect(result.calls[0]).toEqual(result.calls[1]);
  expect(result.calls[0]).toEqual({
    title: "Dearly",
    opts: {
      body: "A new private response is waiting in My letters.",
      icon: "/icons/icon-192.png",
      tag: "dearly-response-a6255de1-45ab-4b48-9a70-5c37ad542551",
    },
  });
  expect(result.opened).toEqual(["/dashboard#responses"]);
  expect(result.closed).toBe(1);
});
