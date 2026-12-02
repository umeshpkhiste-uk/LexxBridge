// Writes website/licenses.txt: the license notice of every open-source
// package shipped in the app (production dependencies, transitive). MIT, BSD,
// ISC and Apache-2.0 all require their notice to accompany the software; the
// app's About screen and lexxbridge.com link to this file.
// Re-run after changing dependencies:  node scripts/third-party-notices.mjs
// Fails if a copyleft or unknown license appears, so it gets reviewed.
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const tree = JSON.parse(execSync("npm ls --omit=dev --all --json", { maxBuffer: 1e9 }).toString());
const packages = new Map();
(function walk(node) {
  for (const [name, dep] of Object.entries(node.dependencies ?? {})) {
    const key = `${name}@${dep.version}`;
    if (packages.has(key)) continue;
    packages.set(key, name);
    walk(dep);
  }
})(tree);

const ALLOWED = /^(MIT|ISC|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|0BSD|Unlicense|CC0-1\.0|BlueOak-1\.0\.0|Python-2\.0)$/;
const blocks = [];
const problems = [];
for (const [key, name] of [...packages].sort()) {
  const dir = join("node_modules", name);
  if (!existsSync(join(dir, "package.json"))) continue; // optional peer, not installed or shipped
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const license = typeof pkg.license === "string" ? pkg.license : (pkg.license?.type ?? "UNKNOWN");
  if (!license.split(/ OR | AND |[()]/).some((part) => ALLOWED.test(part.trim()))) problems.push(`${key}: ${license}`);
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  const text = file ? readFileSync(join(dir, file), "utf8").trim() : `Licensed under ${license}. No license file is included in the package.`;
  blocks.push(`${key}\nLicense: ${license}\n\n${text}`);
}

if (problems.length) {
  console.error("Review these licenses before shipping:\n" + problems.join("\n"));
  process.exit(1);
}
const header = `LexxBridge — open-source software notices\n\nLexxBridge includes the following open-source software. Each is used under the license shown.\nGenerated from the app's production dependencies (${blocks.length} packages).\n`;
writeFileSync("website/licenses.txt", [header, ...blocks].join("\n\n" + "=".repeat(78) + "\n\n") + "\n");
console.log(`website/licenses.txt: ${blocks.length} packages`);
