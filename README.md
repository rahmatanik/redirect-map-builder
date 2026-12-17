# redirect-map-builder

[![CI](https://github.com/rahmatanik/redirect-map-builder/actions/workflows/ci.yml/badge.svg)](https://github.com/rahmatanik/redirect-map-builder/actions/workflows/ci.yml) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white) ![Node](https://img.shields.io/badge/node-%3E%3D22.6-339933?logo=node.js&logoColor=white) ![Zero deps](https://img.shields.io/badge/dependencies-0-brightgreen) ![License](https://img.shields.io/badge/license-MIT-blue)

Site migration? Paste your old → new URLs into a CSV and get ready-to-use redirect rules, plus a
report of the mistakes that quietly kill SEO: loops, redirect chains, duplicates, self-redirects.

```csv
from,to,status
/old-page/,/new-page,301
/blog/2019/post,https://example.com/blog/post,301
/shop?id=5,/products/5,302
```

```bash
npx redirect-map-builder redirects.csv apache --flatten --out=redirects.conf
npx redirect-map-builder redirects.csv nginx
npx redirect-map-builder redirects.csv netlify > _redirects
```

Problems are printed to stderr; the exit code is `1` on loops or invalid rows (CI friendly).
`--flatten` points every chain straight at its final destination and drops loops and duplicates.

## Notes

- Apache output uses exact `RedirectMatch` rules (plain `Redirect` also matches child paths); rules with a query string become `RewriteCond`/`RewriteRule` pairs
- Nginx output creates one `map` per status code and prints the `if` lines to add to your `server` block
- Source paths are normalized (leading slash, no trailing slash, spaces encoded)

## License

MIT © Rahmat Ullah
