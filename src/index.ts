export type Status = 301 | 302 | 307 | 308;
export interface Rule { from: string; to: string; status: Status }
export interface Issue { type: "invalid" | "duplicate" | "self" | "loop" | "chain"; from: string; message: string }

const STATUSES = new Set([301, 302, 307, 308]);

/** Minimal CSV parser (quotes, commas in quotes). */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur.trim()); cur = ""; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Source paths are compared without a trailing slash (except "/") and encode spaces. */
export function normalizePath(p: string): string {
  let s = p.trim().replace(/ /g, "%20");
  if (!/^https?:\/\//i.test(s) && !s.startsWith("/")) s = "/" + s;
  if (s.length > 1 && s.endsWith("/") && !s.includes("?")) s = s.slice(0, -1);
  return s;
}

/** Parse `from,to[,status]` rows. A header row is detected and skipped. */
export function parseCsv(text: string): { rules: Rule[]; issues: Issue[] } {
  const rules: Rule[] = [];
  const issues: Issue[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  lines.forEach((line, idx) => {
    const [from = "", to = "", st = ""] = splitCsv(line);
    if (idx === 0 && /^(from|source|old)/i.test(from)) return;
    const status = st ? Number(st) : 301;
    if (!from || !to || !STATUSES.has(status)) {
      issues.push({ type: "invalid", from, message: `Row ${idx + 1}: needs "from,to[,301|302|307|308]"` });
      return;
    }
    if (/^https?:\/\//i.test(from)) {
      issues.push({ type: "invalid", from, message: `Row ${idx + 1}: "from" must be a path, not a full URL` });
      return;
    }
    rules.push({ from: normalizePath(from), to: /^https?:\/\//i.test(to) ? to : normalizePath(to), status: status as Status });
  });
  return { rules, issues };
}

/** Follow `to` links through the rule set. Returns the final target and whether it looped. */
function resolve(start: string, map: Map<string, Rule>): { final: string; hops: number; loop: boolean } {
  const seen = new Set<string>([start]);
  let cur = map.get(start)!.to;
  let hops = 1;
  while (map.has(cur)) {
    if (seen.has(cur)) return { final: cur, hops, loop: true };
    seen.add(cur);
    cur = map.get(cur)!.to;
    hops++;
  }
  return { final: cur, hops, loop: false };
}

export function analyze(rules: Rule[]): Issue[] {
  const issues: Issue[] = [];
  const map = new Map<string, Rule>();
  for (const r of rules) {
    if (map.has(r.from)) { issues.push({ type: "duplicate", from: r.from, message: `${r.from} appears more than once (first rule wins)` }); continue; }
    map.set(r.from, r);
  }
  for (const r of map.values()) {
    if (r.from === r.to) { issues.push({ type: "self", from: r.from, message: `${r.from} redirects to itself` }); continue; }
    const res = resolve(r.from, map);
    if (res.loop) issues.push({ type: "loop", from: r.from, message: `${r.from} is part of a redirect loop` });
    else if (res.hops > 1) issues.push({ type: "chain", from: r.from, message: `${r.from} takes ${res.hops} hops; point it straight at ${res.final}` });
  }
  return issues;
}

/** Drop duplicates, self-redirects and loops, and point chains straight at their final target. */
export function flatten(rules: Rule[]): Rule[] {
  const map = new Map<string, Rule>();
  for (const r of rules) if (!map.has(r.from)) map.set(r.from, r);
  const out: Rule[] = [];
  for (const r of map.values()) {
    if (r.from === r.to) continue;
    const res = resolve(r.from, map);
    if (res.loop) continue;
    out.push({ ...r, to: res.final });
  }
  return out;
}

const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

/** Apache: exact-match RedirectMatch rules (plain `Redirect` would also match child paths). */
export function toApache(rules: Rule[]): string {
  return rules.map((r) => {
    const [path, query] = r.from.split("?");
    if (query) return `RewriteCond %{QUERY_STRING} ^${esc(query)}$\nRewriteRule ^${esc(path!.replace(/^\//, ""))}$ ${r.to}? [R=${r.status},L]`;
    return `RedirectMatch ${r.status} ^${esc(r.from)}/?$ ${r.to}`;
  }).join("\n") + "\n";
}

/** Nginx: one `map` per status code. Use inside `http {}` and add the `if` snippet in `server {}`. */
export function toNginx(rules: Rule[]): string {
  const by = new Map<number, Rule[]>();
  for (const r of rules) by.set(r.status, [...(by.get(r.status) ?? []), r]);
  let out = "";
  for (const [status, list] of by) {
    out += `map $request_uri $redirect_${status} {\n    default "";\n`;
    for (const r of list) out += `    "${r.from.replace(/"/g, '\\"')}" "${r.to.replace(/"/g, '\\"')}";\n`;
    out += "}\n\n";
  }
  out += "# inside server { ... }:\n";
  for (const status of by.keys()) out += `# if ($redirect_${status}) { return ${status} $redirect_${status}; }\n`;
  return out;
}

/** Netlify / Cloudflare Pages `_redirects` file. */
export function toNetlify(rules: Rule[]): string {
  return rules.map((r) => `${r.from} ${r.to} ${r.status}`).join("\n") + "\n";
}
