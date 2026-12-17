#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { analyze, flatten, parseCsv, toApache, toNetlify, toNginx } from "./index.ts";

const args = process.argv.slice(2);
const [file, format = "apache"] = args.filter((a) => !a.startsWith("--"));
const fix = args.includes("--flatten");
const out = args.find((a) => a.startsWith("--out="))?.slice(6);
if (!file) {
  console.error("Usage: redirect-map-builder <redirects.csv> [apache|nginx|netlify] [--flatten] [--out=file]");
  process.exit(2);
}
const parsed = parseCsv(readFileSync(file, "utf8"));
const issues = [...parsed.issues, ...analyze(parsed.rules)];
for (const i of issues) console.error(`${i.type.toUpperCase().padEnd(9)} ${i.message}`);
const rules = fix ? flatten(parsed.rules) : parsed.rules;
const text = format === "nginx" ? toNginx(rules) : format === "netlify" ? toNetlify(rules) : toApache(rules);
if (out) writeFileSync(out, text); else process.stdout.write(text);
process.exit(issues.some((i) => i.type === "loop" || i.type === "invalid") ? 1 : 0);
