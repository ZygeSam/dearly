import { z } from "zod";
export const accountEmail = z
  .string()
  .max(320)
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));
export function mailbox(email: string) {
  const [local, domain] = email.trim().toLowerCase().split("@");
  return domain === "gmail.com" || domain === "googlemail.com"
    ? local.split("+")[0].replaceAll(".", "") + "@gmail.com"
    : email.trim().toLowerCase();
}
export function taggedGmail(email: string) {
  return email.includes("+") && mailbox(email).endsWith("@gmail.com");
}
export function safeForm(value: unknown, depth = 0): boolean {
  if (depth > 20) return false;
  if (typeof value === "string")
    return Array.from(value).every((ch) => {
      const code = ch.codePointAt(0)!;
      return (
        code === 9 ||
        code === 10 ||
        code === 13 ||
        (code >= 32 && code !== 127 && (code < 0xd800 || code > 0xdfff))
      );
    });
  if (typeof value === "number") return Number.isFinite(value);
  if (!value || typeof value !== "object") return true;
  return Object.entries(value).every(
    ([k, v]) =>
      !["__proto__", "constructor", "prototype"].includes(k) &&
      safeForm(k, depth + 1) &&
      safeForm(v, depth + 1),
  );
}
