export function expiryCalendar(expires: string, now: number) {
  const end = Date.parse(expires);
  if (!Number.isFinite(end) || end <= now) return null;
  const stamp = (t: number) =>
    new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const alarm = (trigger: string) => [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Check My letters in Dearly",
    "TRIGGER:" + trigger,
    "END:VALARM",
  ];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dearly//Link expiry//EN",
    "BEGIN:VEVENT",
    "UID:" + crypto.randomUUID() + "@dearly",
    "DTSTAMP:" + stamp(now),
    "DTSTART:" + stamp(end),
    "SUMMARY:Dearly letter link expires",
    "CLASS:PRIVATE",
    "TRANSP:TRANSPARENT",
    ...(end - now > 86400000 ? alarm("-P1D") : []),
    ...alarm("PT0S"),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
