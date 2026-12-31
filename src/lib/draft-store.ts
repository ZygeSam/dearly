import type { DraftNamespace } from "@/modules/identity/public";
import { emptyLetter, uuidSchema, type Letter } from "./contracts";

export type Draft = {
  letter: Letter;
  id?: string;
  published?: boolean;
  idempotencyKey?: string;
};

const key = "dearly-draft-v1";

export function parseDraftScope(value: unknown): string | undefined {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function draftHref(path: "/create" | "/create/preview", scope?: string) {
  return scope ? path + "?draft=" + encodeURIComponent(scope) : path;
}

function prefix(namespace: DraftNamespace) {
  return namespace === "guest" ? key : key + ":" + namespace;
}
function storageKey(scope?: string, namespace: DraftNamespace = "guest") {
  return scope ? prefix(namespace) + ":" + scope : prefix(namespace);
}

export function newDraft(): Draft {
  return { letter: { ...emptyLetter } };
}

export function loadDraft(
  scope?: string,
  namespace: DraftNamespace = "guest",
): Draft {
  try {
    const saved = localStorage.getItem(storageKey(scope, namespace));
    if (saved) {
      const data = JSON.parse(saved);
      if (data?.letter && typeof data.letter.message === "string")
        return { ...data, letter: { ...emptyLetter, ...data.letter } };
    }
  } catch {}
  return newDraft();
}

// Entering the editor is a writing action, never a management action.
export function loadWritingDraft(
  scope?: string,
  namespace: DraftNamespace = "guest",
): Draft {
  const draft = loadDraft(scope, namespace);
  return draft.published ? newDraft() : draft;
}

export function saveDraft(
  draft: Draft,
  scope?: string,
  namespace: DraftNamespace = "guest",
) {
  try {
    localStorage.setItem(storageKey(scope, namespace), JSON.stringify(draft));
  } catch {}
}

export function clearDraft(
  scope?: string,
  namespace: DraftNamespace = "guest",
) {
  try {
    localStorage.removeItem(storageKey(scope, namespace));
  } catch {}
}

function draftScopes(namespace: DraftNamespace): (string | undefined)[] {
  const scopes: (string | undefined)[] = [undefined];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (name?.startsWith(prefix(namespace) + ":")) {
        const scope = parseDraftScope(name.slice(prefix(namespace).length + 1));
        if (scope) scopes.push(scope);
      }
    }
  } catch {}
  return scopes;
}

// Only call with a letter ID obtained from an owner-authorized server response.
export function findDraftForLetter(
  id: string,
  namespace: DraftNamespace = "guest",
) {
  for (const scope of draftScopes(namespace)) {
    const draft = loadDraft(scope, namespace);
    if (draft.id === id) return { draft, scope };
  }
}

export function clearDraftsForLetter(
  id: string,
  namespace: DraftNamespace = "guest",
) {
  for (const scope of draftScopes(namespace)) {
    if (loadDraft(scope, namespace).id === id) clearDraft(scope, namespace);
  }
}

// After an explicit successful claim, remove server-backed guest caches.
// Server-saved letters can be reopened from the account archive.
export function clearClaimedGuestDrafts() {
  for (const scope of draftScopes("guest")) {
    if (loadDraft(scope, "guest").id) clearDraft(scope, "guest");
  }
}
export function clearAccountDrafts(namespace: DraftNamespace) {
  if (namespace === "guest") return;
  for (const scope of draftScopes(namespace)) clearDraft(scope, namespace);
}
