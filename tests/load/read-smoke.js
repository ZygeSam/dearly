// k6 preliminary read smoke. Synthetic letter only; explicitly authorized staging only.
import http from "k6/http";
import {check,sleep} from "k6";
if (__ENV.AUTHORIZED_STAGING !== "yes" || !__ENV.STAGING_URL?.startsWith("https://") || !__ENV.SYNTHETIC_TOKEN?.match(/^[A-Za-z0-9_-]{43}$/)) {
  throw new Error("Set AUTHORIZED_STAGING=yes, STAGING_URL, SYNTHETIC_TOKEN for an authorized private staging synthetic letter");
}
const base=__ENV.STAGING_URL.replace(/\/$/,"");
export const options={
  systemTags: ["status", "method", "name", "check", "error_code"],
  vus: Number(__ENV.VUS || 2),
  duration: __ENV.DURATION || "15s",
  thresholds:{http_req_duration:["p(95)<500"],http_req_failed:["rate<0.01"],checks:["rate>0.99"]},
};
export default function readSmoke(){
  const response=http.get(base+"/api/public/letters/"+__ENV.SYNTHETIC_TOKEN,{tags:{name:"GET /api/public/letters/:token"}});
  check(response,{"synthetic letter readable":r=>r.status===200,"no-store":r=>String(r.headers["Cache-Control"]).includes("no-store")});
  sleep(1);
}
