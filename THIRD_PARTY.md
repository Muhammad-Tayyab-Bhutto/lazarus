# Third-party software

All LAZARUS code in this repository was written during the Kiroween 2026 submission period. It depends on the packages below.

| Package | License | Use |
|---|---|---|
| next, react, react-dom | MIT | Web dashboard |
| tailwindcss, @tailwindcss/postcss, postcss | MIT | Styling |
| zod | MIT | Schema validation |
| fast-check | MIT | Property-based testing and the Exorcist engine |
| vitest | MIT | Test runner |
| tsx | MIT | Runs the TypeScript CLI |
| playwright-core | Apache-2.0 | Drives headless Chrome for the demo-video recorder (dev only) |
| server-only | MIT | Keeps server modules out of client bundles |
| typescript, @types/node | Apache-2.0, MIT | Type checking |
| Playfair Display, JetBrains Mono (via next/font/google) | SIL OFL 1.1 | Fonts |

External services used at runtime: GitHub REST API, registry.npmjs.org, api.npmjs.org downloads, api.osv.dev, Vercel (hosting).

## Third-party code that appears in recorded runs

`runs/` and `apps/web/fixtures/` contain run logs and patches produced by resurrecting other people's packages. That code remains under its own license and authors:

- **object-path** 0.11.8, MIT, (c) Mario Casciaro: https://github.com/mariocasciaro/object-path
- **lodash.set** 4.3.2, MIT, (c) John-David Dalton and contributors: https://github.com/lodash/lodash (resurrection pending)
