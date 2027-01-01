import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../../src/app/sponsor-frame/route";
afterEach(() => vi.unstubAllEnvs());
const tag = "https://bicea.org/22/" + "a".repeat(32);
it.each([
  ["mobile", 320, 50],
  ["desktop", 728, 90],
])("isolates the %s placement", async (unit, width, height) => {
  vi.stubEnv("NEXT_PUBLIC_ADSTERRA_ENABLED", "true");
  vi.stubEnv("ADSTERRA_" + String(unit).toUpperCase() + "_SRC", tag);
  const response = GET(
    new Request("https://example.org/sponsor-frame?unit=" + unit),
  );
  expect(response.headers.get("Content-Security-Policy")).not.toContain(
    "allow-same-origin",
  );
  expect(response.headers.get("Referrer-Policy")).toBe("origin");
  const html = await response.text();
  expect(html).toContain(tag);
  expect(html).toContain('<script data-cfasync="false">var atOptions=');
  expect(html).toContain('<script data-cfasync="false" src="' + tag + '">');
  expect(html).toContain('key:"' + "a".repeat(32));
  expect(html).toContain("width:" + width + ",height:" + height);
});
it("does not run a disabled or malformed placement", async () => {
  const request = new Request("https://example.org/sponsor-frame?unit=mobile");
  vi.stubEnv("NEXT_PUBLIC_ADSTERRA_ENABLED", "false");
  vi.stubEnv("ADSTERRA_MOBILE_SRC", tag);
  expect(await GET(request).text()).not.toContain("<script");
  vi.stubEnv("NEXT_PUBLIC_ADSTERRA_ENABLED", "true");
  vi.stubEnv("ADSTERRA_MOBILE_SRC", tag + '"><script>');
  expect(await GET(request).text()).not.toContain("<script");
});
