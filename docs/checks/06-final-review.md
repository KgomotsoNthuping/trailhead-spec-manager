# Final application review

Prepared on 6 December 2026. The dashboard, specification editor, live definition rules and automatic setup are implemented. This update adds a sequential local check command, locked CI installation, a project PR template and the Shopify walkthrough.

## Local evidence

The [command report](06-local-checks.json) records the actual Node version, exit status and duration for typecheck, lint, tests and production build. The [test output](06-test-output.txt) covers 70 tests with synthetic products and fake API responses.

All six GraphQL operations pass offline validation against the cached public Admin API `2026-10` schema. The [schema report](06-graphql-checks.json) includes its hash. Definition creation variables were also checked in the [setup schema report](05-schema-validation.json).

The [deliberate-failure record](06-deliberate-failures.md) contains the real `tonee` type error, the failing weakened-validator test, their restored passing checks, an offline query-typo check and the earlier anonymous GET/POST results.

The workflow uses the committed lockfile and cutoff, generates Prisma, then runs `node scripts/check-project.cjs`. Its execution on GitHub remains pending until the branch is pushed. No app registration, dependency version or product-writing code is changed by this update.

## Evidence still needed in Shopify

| Check | Status |
| --- | --- |
| Install and render inside Shopify Admin | Pending |
| Pages one and three, both paging directions, picker cancellation | Pending |
| Save bar, busy state, discard and one success toast | Pending |
| Field refusal with retained input and no success toast | Pending |
| Saved weight on theme product page, card and connected Stat | Pending |
| Live changed choice followed by the select and action | Pending |
| Deliberate query typo during authenticated page load, then restoration | Pending |
| Actual request costs from a store | Pending |
| Reviewer-owned fresh store and screenshot | Pending |

Use [Shopify review](../SHOPIFY_REVIEW.md) for the steps and the [main checklist](README.md) to record results. The PR template names the evidence to attach. Local checks establish only the results they exercised; the fresh-store screenshot and embedded app review must still be completed before final hand-in.
