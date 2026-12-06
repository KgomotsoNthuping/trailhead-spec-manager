# Specification editor checks

Prepared on 6 December 2026. This update adds the edit form, live definition reads, server validation and specification writes to the existing dashboard.

## Implemented behaviour

- Both the editor loader and action authenticate before reading parameters, form input or Shopify data.
- Weight accepts a positive decimal and a known unit within the definition's current bounds.
- Waterproof choices come from Shopify's definition in the loader and are fetched again for every save.
- Materials support adding and removing rows. The server trims names, removes blank rows and case-insensitive repeats, and enforces count and length limits.
- Unknown keys, files, missing scalar values and repeated scalar values are refused.
- The complete form is checked before any mutation.
- Populated values use one `metafieldsSet` call with server-built variables, Product owners and namespace `custom`.
- Cleared values use `metafieldsDelete`; blank strings and empty arrays are not written as specifications.
- A refused set skips deletion. A failed deletion after a successful set reports partial success and shows current saved values when they can be read.
- Only a fully confirmed save resets the form and requests a success toast. Refusals preserve submitted text and map errors to fields.
- A synchronous submission guard prevents duplicate button submissions; controls and the in-page save button are busy during the request.
- The `data-save-bar` form supports save and discard events. Custom input/change events and field properties are synchronized for React 18.

Definitions must already exist in this version. Missing or unusable definitions block saving with a settings explanation. Automatic creation is the next update.

## Local results

| Check | Result |
| --- | --- |
| `npm test` | Passed: 53 tests, zero failures |
| `npm run typecheck` | Passed with Polaris types `1.0.1` |
| `npm run lint` | Passed |
| `npm run build` | Passed: client and server |
| Definition query, set mutation and delete mutation | Passed offline validation against the cached Admin GraphQL `2026-10` schema |

The [test output](04-editor-tests.txt) includes -60 g, an invented rating, unknown units, forged form fields, missing definitions, changed choices, API refusals, delete failures, uncertain responses and mismatching readback. Tests use fake API responses and a synthetic catalogue; they do not install an app or write to Shopify.

The GraphQL checker used the local cached schema with SHA-256 `00fae4b1118eed700047a640cc1c04213d262c601dd97384cd662ab3221255c5`. The editor source was not submitted to a hosted source checker.

## Anonymous production requests

The production build was started locally with made-up API key, secret, app URL and product scope. Curl sent GET and POST requests to `/app/products/7` with a browser user agent and no cookies or authorization header. Scripts and redirects were not followed.

| Request | Observed result | Product data |
| --- | --- | --- |
| GET | HTTP 200 containing Shopify's App Bridge bootstrap document | Absent; editor not rendered |
| POST | HTTP 200 containing Shopify's App Bridge bootstrap document | Absent; editor not rendered |

HTTP 200 here is an authentication/bootstrap handoff, not an authenticated page or successful save. Earlier requests with an automated user agent received HTTP 410 from the SDK's bot guard. The [probe record](04-auth-probe.json) contains response sizes and digests. The SDK authentication guards were kept intact.

These requests demonstrate the observed anonymous-request behaviour with made-up keys. They do not prove a successful installation, a valid session or writes against a real store.

## Verify inside Shopify

- [ ] Open a product with the existing three definitions available.
- [ ] Change weight, rating and materials; verify that the save bar appears.
- [ ] Save, check the busy state and verify that repeated clicks do not submit twice.
- [ ] Confirm one success toast and a clean form after the save.
- [ ] Read the product again and confirm that the saved values persisted.
- [ ] Check the product's Specifications section, card weight and connected Product weight Stat in the theme preview.
- [ ] Clear a field and confirm that its metafield and theme row are removed.
- [ ] Submit -60 g; confirm a field error, retained input and no success toast.
- [ ] Change a choice in the Admin definition, refresh the editor, then verify the new choice and refusal of the removed choice without code changes.
- [ ] Verify discard, material-row changes and save-bar behaviour in the real iframe.
- [ ] Record a real Shopify refusal and check its field mapping and retained input.

The contextual save bar, iframe interactions, live toast, real Shopify writes and theme screenshots remain native checks. Reviewer-store setup remains part of the later definition-initialization and final review work.
