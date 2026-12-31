import { expect, it } from "vitest";
import { expiryCalendar } from "../../src/components/expiry-calendar";
it("limits calendar alarms to future dates and emits UTC expiry", () => {
  const t = Date.parse("2026-12-25T10:00:00Z");
  const date = "2026-12-27T11:00:00+01:00";
  expect(expiryCalendar(date, t)).toContain("DTSTART:20261227T100000Z\r\n");
  expect(expiryCalendar(date, t)).toContain("TRIGGER:-P1D");
  expect(expiryCalendar(date, t + 86400000)).not.toContain("-P1D");
  expect(expiryCalendar(date, t + 172800000)).toBeNull();
});
