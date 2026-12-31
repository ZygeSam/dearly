import { expect, it } from "vitest";
import { keepsake } from "@/components/keepsake-file";
import { sampleLetter } from "@/lib/contracts";
it("keeps offline messages as text and never embeds active recipient markup", () => {
  const l = {
    ...sampleLetter,
    message: "</p><script>alert(1)</script>",
    revealConfig: { accentColor: "red}</style>", greeting: "<img src=x>" },
  };
  const file = keepsake(l, true);
  expect(file).not.toContain("<script>");
  expect(file).not.toContain("<img");
  expect(file).not.toContain("red}</style>");
  expect(keepsake(l, false)).toContain(l.message);
});
