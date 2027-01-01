// Isolate the network tag from account sessions and private letter URLs.
export function GET(req: Request) {
  const size = new URL(req.url).searchParams.get("unit");
  const desktop = size === "desktop";
  const src = desktop
    ? process.env.ADSTERRA_DESKTOP_SRC
    : process.env.ADSTERRA_MOBILE_SRC;
  const match =
    process.env.NEXT_PUBLIC_ADSTERRA_ENABLED === "true" &&
    (desktop || size === "mobile") &&
    (src?.match(/^https:\/\/bicea\.org\/22\/([a-f0-9]{32})$/) ??
      src?.match(/^https:\/\/[a-z0-9.-]+\/([a-f0-9]{32})\/invoke\.js$/i));
  const body =
    match && src
      ? `<script data-cfasync="false">var atOptions={key:"${match[1]}",format:"iframe",width:${desktop ? 728 : 320},height:${desktop ? 90 : 50},params:{}};</script><script data-cfasync="false" src="${src}"></script>`
      : "<p>Dearly &middot; Send a little joy with a letter.</p>";
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Advertisement</title><style>body{margin:0;text-align:center;font:14px system-ui;color:#194a40}iframe{border:0}body:has(iframe,img,video,canvas,object,a) .fallback{display:none}.fallback{position:fixed;inset:0;display:grid;place-content:center;background:#edf6ed;color:#194a40;pointer-events:none;z-index:-1}</style><body>' +
      body +
      (match
        ? '<div class="fallback">Dearly &middot; Send a little joy with a letter.</div>'
        : "") +
      "</body></html>",
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Frame-Options": "SAMEORIGIN",
        "Referrer-Policy": "origin",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy":
          "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; base-uri 'none'; frame-ancestors 'self'; frame-src https:; style-src 'unsafe-inline'; img-src data: https:; connect-src https:; script-src 'unsafe-inline' " +
          (match && src ? new URL(src).origin : ""),
      },
    },
  );
}
