import { describe, expect, it } from "vitest";
import {
  levelForXp,
  rankForLevel,
  xpForLevel,
} from "@/modules/gamification/public";

describe("gamification rank bands and XP curve", () => {
  it("maps levels 1..1000 to all PRD rank bands", () => {
    expect(rankForLevel(1)).toBe("Kindness Beginner");
    expect(rankForLevel(25)).toBe("Kindness Beginner");
    expect(rankForLevel(26)).toBe("Thoughtful Soul");
    expect(rankForLevel(151)).toBe("Heart Giver");
    expect(rankForLevel(451)).toBe("Memory Maker");
    expect(rankForLevel(951)).toBe("Kindness Legend");
    expect(rankForLevel(1000)).toBe("Appreciation Icon");
  });

  it("keeps xpForLevel monotonic and consistent with levelForXp", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(20);
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(19)).toBe(1);
    expect(levelForXp(20)).toBe(2);
    for (const lvl of [1, 10, 25, 100, 351, 500, 999, 1000]) {
      expect(levelForXp(xpForLevel(lvl))).toBe(lvl);
    }
    expect(levelForXp(xpForLevel(1000) + 50000)).toBe(1000);
  });
});
