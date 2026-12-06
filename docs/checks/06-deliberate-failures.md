# Deliberate failures and restoration

Prepared on 6 December 2026. Type and validator experiments used a disposable source copy with the real pinned dependencies. The delivered application source was not weakened. Each temporary edit was restored and its normal check passed before the next experiment.

## Misspelled Polaris property

Changed the existing `s-badge` property in `app/components/specification-status.tsx` from `tone` to `tonee`, then ran `npm run typecheck`.

- [Actual failing output](06-polaris-prop-failure.txt): exit 2; TypeScript rejects `tonee`.
- [Restored output](06-polaris-prop-restored.txt): exit 0 after restoring `tone`.

This checks the pinned component declarations. It does not establish how the component renders in the Admin iframe.

## Negative weight accepted by a weakened validator

Temporarily removed the positive-decimal/nonpositive checks and the lower weight bound in `app/lib/spec-validation.ts`. This allowed the deliberately invalid `-60` g form through the pure function. Ran:

```powershell
node --experimental-strip-types --test --test-name-pattern="refuses invalid weight -60 g" tests/spec-validation.test.mjs
```

- [Actual failing output](06-negative-weight-failure.txt): exit 1; the named negative-weight test rejects the weakened implementation.
- [Restored output](06-negative-weight-restored.txt): exit 0 after restoring the original validator.

[Restoration hashes and statuses](06-failure-results.json) record that the edited source files returned to their original bytes. The [full final test output](06-test-output.txt) includes the negative weight, invented rating and changed-choice checks.

## Misspelled GraphQL field

Changed `title` to `titlee` in a local copy of `PRODUCT_PAGE_QUERY`, then validated it against the cached public Admin API `2026-10` schema. The schema rejected the unknown field. Passed that error through a synthetic API response into the real product-query helper; it raised a safe `ProductDataError` and logged the query failure. The unmodified query validates successfully.

[Offline result](06-graphql-checks.json) records the schema error, helper output and validation of all six real operations. This is an offline experiment with a simulated API error, not an authenticated page load.

The required development-store page-load experiment remains pending. Follow [Shopify review](../SHOPIFY_REVIEW.md#deliberately-break-a-query), record the actual page and server output, restore `title`, and confirm normal loading.

## Anonymous GET and POST

The earlier production-build experiment used made-up app keys, no cookies or authorization, and curl with a browser user agent against `/app/products/7`.

| Method | Actual response | Interpretation |
| --- | --- | --- |
| GET | HTTP 200; 6,429-byte App Bridge bootstrap document | No product data; editor not rendered. |
| POST | HTTP 200; 6,361-byte App Bridge bootstrap document | No product data; no successful save. |

[Original probe record](04-auth-probe.json) includes response digests and its limits. Authentication guards remain unchanged in this update. HTTP 200 for the bootstrap is not proof of an authenticated editor. This experiment does not establish installation or real-store writes.

To repeat on your own build, run `npm.cmd run build`, then start a separate local server using explicitly made-up values:

```powershell
$env:SHOPIFY_API_KEY = "local-review-key"
$env:SHOPIFY_API_SECRET = "local-review-secret"
$env:SHOPIFY_APP_URL = "http://localhost:3055"
$env:SCOPES = "write_products"
$env:PORT = "3055"
npm.cmd start
```

In another PowerShell terminal, request the implemented edit route without a session. Do not follow redirects:

```powershell
curl.exe -i -A "Mozilla/5.0" "http://localhost:3055/app/products/7"
curl.exe -i -A "Mozilla/5.0" -X POST --data "weightValue=-60&weightUnit=grams&waterproofRating=&materials=" "http://localhost:3055/app/products/7"
```

Record each actual status and body, and check that neither includes product data or an editor form. Stop the server and close its terminal to discard the temporary environment before returning to normal development. Capture only made-up values and anonymous responses.
