// Next App Router currently embeds hydration scripts and inline styles. A
// restrictive baseline preserves static rendering; nonce CSP needs browser
// and caching validation before changing this to strict-dynamic.
export function contentSecurityPolicy(
  development: boolean,
  supabaseUrl?: string,
) {
  let origin = "";
  try {
    const url = new URL(supabaseUrl || "");
    if (url.protocol === "https:" || (development && url.protocol === "http:"))
      origin = " " + url.origin;
  } catch {}
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'" + (development ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'" + origin + (development ? " ws: wss:" : ""),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    process.env.NEXT_PUBLIC_ADSTERRA_ENABLED === "true"
      ? "frame-src 'self'"
      : "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ");
}
