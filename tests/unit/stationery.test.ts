import { it, expect } from "vitest";
import { existsSync } from "node:fs";
import { sampleLetter } from "@/lib/contracts";
import { revealDirectionByKey } from "@/modules/reveals/public";
import { coverStyle, keepsake } from "@/components/keepsake-file";
it("loads a local image for each experience and carries the palette into downloads", () => {
  for (const revealKey of Object.keys(revealDirectionByKey)) {
    const letter = { ...sampleLetter, revealKey };
    const art = coverStyle(letter);
    expect(art.keys).toContain(revealKey);
    expect(existsSync("public" + art.image)).toBe(true);
    expect(keepsake(letter, true)).toContain(art.paper);
  }
});
it("uses a readable night sheet and rejects unsafe image data", () => {
  const l = {
    ...sampleLetter,
    revealKey: "north-pole-express",
    revealConfig: { paperStyle: "midnight" },
  };
  expect(coverStyle(l).ink).toBe("#fff2d9");
  expect(keepsake(l, true, "url(evil)")).not.toContain("evil");
});
