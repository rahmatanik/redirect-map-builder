import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, flatten, normalizePath, parseCsv, toApache, toNetlify, toNginx } from "../src/index.ts";

test("parses CSV with header, quotes and default status", () => {
  const { rules, issues } = parseCsv('from,to,status\n/old/,/new,\n"/a b","/c",302\n/bad,,\n');
  assert.deepEqual(rules, [
    { from: "/old", to: "/new", status: 301 },
    { from: "/a%20b", to: "/c", status: 302 },
  ]);
  assert.equal(issues.length, 1);
});

test("normalizes paths", () => {
  assert.equal(normalizePath("blog/post/"), "/blog/post");
  assert.equal(normalizePath("/"), "/");
});

test("detects duplicates, self redirects, loops and chains", () => {
  const { rules } = parseCsv("/a,/b\n/b,/c\n/x,/y\n/y,/x\n/s,/s\n/a,/z");
  const types = analyze(rules).map((i) => i.type).sort();
  assert.deepEqual(types, ["chain", "duplicate", "loop", "loop", "self"]);
});

test("flatten collapses chains and drops loops", () => {
  const { rules } = parseCsv("/a,/b\n/b,/c\n/x,/y\n/y,/x\n/dup,/q\n/dup,/r");
  assert.deepEqual(flatten(rules).map((r) => `${r.from}>${r.to}`), ["/a>/c", "/b>/c", "/dup>/q"]);
});

test("renders Apache, Nginx and Netlify", () => {
  const { rules } = parseCsv("/old.html,https://example.com/new,301\n/tmp,/other,302\n/q?id=5,/item/5");
  const apache = toApache(rules);
  assert.match(apache, /RedirectMatch 301 \^\/old\\\.html\/\?\$ https:\/\/example\.com\/new/);
  assert.match(apache, /RewriteCond %\{QUERY_STRING\} \^id=5\$/);
  assert.match(toNginx(rules), /map \$request_uri \$redirect_302/);
  assert.equal(toNetlify(rules).split("\n")[0], "/old.html https://example.com/new 301");
});
