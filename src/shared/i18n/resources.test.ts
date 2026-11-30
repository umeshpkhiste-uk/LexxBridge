// Reads the source tree, so it needs Node's types (tsconfig lists only the app's).
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import en from "./resources/en.json";
import hi from "./resources/hi.json";
import mr from "./resources/mr.json";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out[key] = v;
    else Object.assign(out, flatten(v, key));
  }
  return out;
}

const placeholders = (text: string) => (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort().join(",");

const EN = flatten(en);

describe.each([
  ["hi", hi],
  ["mr", mr],
])("%s translation", (_lang, resource) => {
  const translated = flatten(resource as Tree);

  it("has every English key", () => {
    expect(Object.keys(EN).filter((k) => !(k in translated))).toEqual([]);
  });

  it("keeps the same {{placeholders}}", () => {
    const mismatched = Object.keys(EN).filter((k) => k in translated && placeholders(EN[k]) !== placeholders(translated[k]));
    expect(mismatched).toEqual([]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

it("every t(\"…\") key used in the app exists in en.json", () => {
  const missing = new Set<string>();
  for (const file of sourceFiles(join(__dirname, "../.."))) {
    for (const match of readFileSync(file, "utf8").matchAll(/\btr?\(\s*"([\w.]+)"/g)) {
      if (!(match[1] in EN) && !(`${match[1]}_one` in EN)) missing.add(`${match[1]} (${file.split("/src/")[1]})`);
    }
  }
  expect([...missing]).toEqual([]);
});
