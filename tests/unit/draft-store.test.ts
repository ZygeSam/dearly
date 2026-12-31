import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDraft,
  clearAccountDrafts,
  clearClaimedGuestDrafts,
  clearDraftsForLetter,
  draftHref,
  findDraftForLetter,
  loadDraft,
  loadWritingDraft,
  newDraft,
  parseDraftScope,
  saveDraft,
} from "@/lib/draft-store";

beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return entries.size;
    },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (k: string) => entries.get(k) ?? null,
    setItem: (k: string, value: string) => entries.set(k, value),
    removeItem: (k: string) => entries.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("recipient-to-creator draft isolation", () => {
  it("does not resume or change a previous published letter", () => {
    const published = {
      letter: { ...newDraft().letter, message: "Previous sender's message" },
      published: true,
      id: randomUUID(),
    };
    saveDraft(published);
    const scope = randomUUID();
    expect(loadWritingDraft(scope)).toEqual(newDraft());
    const response = {
      letter: { ...newDraft().letter, message: "New message" },
    };
    saveDraft(response, scope);
    expect(loadWritingDraft(scope)).toEqual(response);
    expect(loadDraft()).toEqual(published);
    expect(loadWritingDraft()).toEqual(newDraft());
  });

  it("keeps an unfinished default draft and other recipient entry drafts intact", () => {
    const previous = {
      letter: { ...newDraft().letter, message: "Unfinished earlier message" },
    };
    const first = randomUUID();
    const second = randomUUID();
    saveDraft(previous);
    saveDraft(
      { letter: { ...newDraft().letter, message: "First new draft" } },
      first,
    );
    expect(loadWritingDraft(second)).toEqual(newDraft());
    saveDraft(newDraft(), second);
    clearDraft(second);
    expect(loadDraft(first).letter.message).toBe("First new draft");
    expect(loadWritingDraft()).toEqual(previous);
  });

  it("resolves and clears only the owner-authorized letter's cached drafts", () => {
    const id = randomUUID(),
      scope = randomUUID(),
      other = randomUUID();
    const target = { ...newDraft(), id };
    saveDraft(target, scope);
    saveDraft({ ...newDraft(), id: other });
    expect(findDraftForLetter(id)).toEqual({ draft: target, scope });
    clearDraftsForLetter(id);
    expect(findDraftForLetter(id)).toBeUndefined();
    expect(loadDraft().id).toBe(other);
  });

  it("keeps scope across editor and preview links and accepts only UUIDs", () => {
    const scope = randomUUID();
    expect(parseDraftScope(scope)).toBe(scope);
    expect(parseDraftScope("../dashboard")).toBeUndefined();
    expect(parseDraftScope([scope])).toBeUndefined();
    expect(draftHref("/create/preview", scope)).toBe(
      "/create/preview?draft=" + scope,
    );
    expect(draftHref("/create")).toBe("/create");
  });
});

describe("guest and account namespaces", () => {
  it("keeps local drafts and letter lookups separated across identities", () => {
    const a = "account:aaa",
      b = "account:bbb";
    const id = randomUUID(),
      scope = randomUUID();
    const guest = {
      ...newDraft(),
      id,
      letter: { ...newDraft().letter, message: "Guest" },
    };
    const account = {
      ...newDraft(),
      id,
      letter: { ...newDraft().letter, message: "Account A" },
    };
    saveDraft(guest, scope);
    saveDraft(account, scope, a);
    expect(loadDraft(scope, a)).toEqual(account);
    expect(loadDraft(scope, b)).toEqual(newDraft());
    expect(loadDraft(scope)).toEqual(guest);
    expect(findDraftForLetter(id, a)?.draft).toEqual(account);
    expect(findDraftForLetter(id, b)).toBeUndefined();
    clearAccountDrafts(a);
    expect(loadDraft(scope, a)).toEqual(newDraft());
    expect(loadDraft(scope)).toEqual(guest);
  });
  it("clears only server-backed guest caches after claim, not local-only or account drafts", () => {
    const scope = randomUUID(),
      id = randomUUID(),
      a = "account:aaa";
    const local = {
      ...newDraft(),
      letter: { ...newDraft().letter, message: "Local only" },
    };
    saveDraft(local);
    saveDraft({ ...newDraft(), id }, scope);
    saveDraft({ ...newDraft(), id }, scope, a);
    clearClaimedGuestDrafts();
    expect(loadDraft()).toEqual(local);
    expect(loadDraft(scope)).toEqual(newDraft());
    expect(loadDraft(scope, a).id).toBe(id);
  });
});
