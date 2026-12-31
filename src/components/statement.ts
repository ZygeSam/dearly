export type Row = Record<string, string | number | boolean | null>;
export type Data = Record<string, Row[]>;
const quote = (v: unknown) => {
  const t = String(v ?? "");
  return (
    '"' +
    (typeof v === "string" && /^\s*[=+@-]/.test(t) ? "'" : "") +
    t.replaceAll('"', '""') +
    '"'
  );
};
const xml = (v: unknown) =>
  String(v ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function serialize(data: Data, excel: boolean) {
  const rows = Object.entries(data).flatMap(([name, items]) => {
    const keys = Object.keys(items[0] ?? {});
    return [[name], keys, ...items.map((i) => keys.map((k) => i[k])), []];
  });
  if (!excel)
    return "\ufeff" + rows.map((row) => row.map(quote).join(",")).join("\r\n");
  return (
    '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Dearly"><Table>' +
    rows
      .map(
        (r) =>
          "<Row>" +
          r
            .map(
              (v) =>
                '<Cell><Data ss:Type="' +
                (typeof v === "number" ? "Number" : "String") +
                '">' +
                xml(v) +
                "</Data></Cell>",
            )
            .join("") +
          "</Row>",
      )
      .join("") +
    "</Table></Worksheet></Workbook>"
  );
}
// Compare normalized gateway rows with internal orders. Never credits an account.
export function reconcile(orders: Row[], text: string) {
  if (orders.length > 1000)
    throw Error("Choose a shorter period (1,000 orders maximum).");
  const lines = text.trim().split(/\r?\n/);
  if (
    lines.shift()?.trim() !==
      "reference,transaction_id,currency,gross_minor,fees_minor,net_minor" ||
    !lines.length ||
    lines.length > 5000
  )
    throw Error("Use the listed CSV columns and up to 5,000 rows.");
  const ids = new Set<string>(),
    seen = new Set<string>(),
    local = new Map(orders.map((o) => [String(o.reference), o]));
  const checks: Row[] = lines.map((l) => {
    const cols = l.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
    const [reference, id, currency, gross, fees, net] = cols;
    if (
      cols.length !== 6 ||
      !reference ||
      !id ||
      !/^[A-Z]{3}$/.test(currency) ||
      ![gross, fees, net].every(
        (v) => /^\d+$/.test(v) && Number.isSafeInteger(Number(v)),
      )
    )
      throw Error(
        "Check reference, transaction ID, currency and integer minor units.",
      );
    const o = local.get(reference);
    const result =
      seen.has(reference) || ids.has(id)
        ? "Duplicate"
        : !o
          ? "No local order"
          : o.status !== "paid"
            ? "Verify payment"
            : o.transaction_id !== id
              ? "Transaction mismatch"
              : o.currency !== currency || o.amount_minor !== Number(gross)
                ? "Amount mismatch"
                : Number(gross) - Number(fees) !== Number(net)
                  ? "Net mismatch"
                  : "Matched";
    seen.add(reference);
    ids.add(id);
    return {
      reference,
      currency,
      gross_minor: Number(gross),
      fees_minor: Number(fees),
      net_minor: Number(net),
      result,
    };
  });
  for (const o of orders)
    if (o.status === "paid" && !seen.has(String(o.reference)))
      checks.push({
        reference: o.reference,
        currency: o.currency,
        gross_minor: o.amount_minor,
        fees_minor: null,
        net_minor: null,
        result: "Missing from statement",
      });
  return checks;
}
