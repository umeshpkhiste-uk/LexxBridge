// Load test with k6 (https://k6.io):  BASE_URL=https://<staging-url> k6 run scripts/load-test.js
//
// Ramps to 100 virtual users hitting /api/health, which reaches the web app,
// Supabase Auth and the database. Fails if more than 1% of requests fail or
// the slowest 5% take over 1.5 s.
//
// Refuses to run against the live site: the database is on Supabase's Free
// plan and a load test there would slow or pause it for real users. Point it
// at staging (docs/DISASTER_RECOVERY.md §2 explains making a throwaway copy).
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL;
if (!BASE_URL) throw new Error("Set BASE_URL to a staging URL");
if (/lexxbridge\.app/.test(BASE_URL)) throw new Error("Refusing to load-test the live site");

export const options = {
  stages: [
    { duration: "1m", target: 20 },
    { duration: "3m", target: 100 },
    { duration: "1m", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1500"],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/api/health`);
  check(res, { "status 200": (r) => r.status === 200 });
  sleep(1);
}
