# Product dashboard checks

Prepared on 6 December 2026 against the pinned React Router starter and the documented app decisions.

## Delivered behaviour

- Authenticated dashboard with ten products per request and a consistent title sort.
- Next and Previous use Shopify's opaque cursors and the table's native paging events.
- Readable weight, waterproof rating and materials, with Complete or Missing specs badges.
- Product picker cancellation leaves the current page unchanged.
- Product links and successful selections open an authenticated read-only detail page and retain a return path to the same product page.
- Blank fields follow the theme's guards. Legacy zero weight remains present for completeness; positive-weight validation belongs to the coming editor.
- Partial GraphQL failures are rejected; invalid addresses and API failures get readable error pages.
- Starter demo cleanup preserves app registration, dependency versions and authentication webhooks.

The edit form, save action, definition initialization and form-validation suite are still planned.

## Local verification

| Check | Result |
| --- | --- |
| `npm run test:dashboard` | Passed: 19 tests, zero failures |
| `npm run typecheck` | Passed against the installed Polaris `1.0.1` declarations |
| `npm run lint` | Passed |
| `npm run build` | Passed: browser and server bundles |
| Dashboard and single-product GraphQL operations | Validated against Admin API `2026-10`; both reads require product access |

The tests use a synthetic thirty-product catalogue, fake GraphQL responses and temporary configuration files. They cover forward and backward paging, wrong and empty values, precise product IDs, picker cancellation, missing products, response errors, cost-metadata handling and cleanup. The sample query costs inside tests are fixture values, not measurements from a store.

The complete application passed its own TypeScript compiler with its real package exports and Polaris declarations. An additional standalone Shopify-hosted component check was blocked by automatic approval review because it could disclose private source code. Its results are not claimed as passing evidence.

React 18 server-rendered custom elements use `undefined` for inactive loading, disabled and page-availability attributes. Native `nextpage` and `previouspage` listeners are attached and removed through an effect. These choices address the documented custom-element integration requirements; actual browser behaviour still requires the native checks below.

## Native verification still needed

- [ ] Run the app inside the intended Shopify development store.
- [ ] Check actual product titles, readable specs and badges against that store's data.
- [ ] Navigate page one to page three and back to page one, capturing both end states.
- [ ] Open and cancel the real App Bridge picker; confirm the page and URL stay unchanged.
- [ ] Select a product and open its detail page; return to the same catalogue page.
- [ ] Check an unknown product address and a real API failure without exposing raw server details.
- [ ] Record real query costs from the development terminal or loader response metadata.

The query helper logs only the returned cost numbers and useful server-side failure messages. It does not log session records or tokens.

This report does not claim a successful Shopify installation, live screenshots, form saves, definition creation or reviewer-store evidence. Use the main review checklist for those later checks.
