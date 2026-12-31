import { expect, it } from "vitest";
import { letterPages, fitPages } from "@/components/letter-pages";
it("keeps words, paragraph breaks and signatures intact", () => {
  for (const text of [
    "",
    "Short",
    "One paragraph.\n\nAnother.\n".repeat(42),
    "word ".repeat(520),
    "x".repeat(3000),
  ])
    expect(letterPages(text).join("")).toBe(text);
  expect(letterPages("x".repeat(800))).toHaveLength(1);
  expect(letterPages("one two three", 8)).toEqual(["one two ", "three"]);
});

it("fits the measured viewport without losing characters or splitting emoji", () => {
  const emoji = "\u{1F469}\u200D\u{1F4BB}";
  const text = ("word " + emoji + "\n\n").repeat(15) + "x".repeat(400);
  const pages = fitPages(text, (chunk) => chunk.length <= 29);
  expect(pages.join("")).toBe(text);
  expect(
    pages.every(
      (p) =>
        p.length <= 29 &&
        p.length > 0 &&
        !p.replaceAll(emoji, "").includes("\u200D"),
    ),
  ).toBe(true);
});
