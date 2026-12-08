const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");

function prepareKitShipping(root = taskProcess.cwd()) {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  if (!pkg.dependencies?.["@shopify/shopify-app-react-router"])
    throw new Error("Run this from your existing trailhead-spec-manager app.");
  if (
    !fs.existsSync(
      path.join(root, "extensions/kit-deal/src/shipping-discount.test.mjs"),
    )
  )
    throw new Error(
      "Copy the complete shipping update into the app before preparing its README.",
    );
  const notes = fs.readFileSync(
    path.join(root, "docs/discounts/SHIPPING.md"),
    "utf8",
  );
  if (!notes.startsWith("## Kit Deal shipping\n"))
    throw new Error("The shipping walkthrough is incomplete.");
  const file = path.join(root, "README.md");
  const original = fs.readFileSync(file, "utf8");
  const replacements = [
    [
      "The Kit Deal is being added to the existing Spec Manager app. The first checkpoint keeps the CLI-generated JavaScript extension unchanged. These decisions describe the custom implementation that follows; the generated demonstration code does not implement them yet.",
      "The Kit Deal extends the existing Spec Manager app. The first checkpoint recorded the unchanged CLI-generated JavaScript scaffold. The shared parser and both custom discount targets are now implemented; the starter record remains as historical evidence.",
    ],
    [
      "The two input queries will be replaced after the untouched starter checkpoint.",
      "The two input queries have been replaced after recording the untouched starter checkpoint.",
    ],
    [
      "Each query must stay within the byte and cost limits for the chosen Function API version. Measure its UTF-8 byte length and actual schema cost when the final queries exist. No measured cost is claimed for these planned queries. Asking for unrelated product fields adds input, query cost and parsing work without helping either rule.",
      "The product query is 393 UTF-8 bytes and the shipping query is 580 bytes in the local source checks. Both validate against the cached public 2026-10 schema. Actual Shopify query cost remains pending a linked Function build. Asking for unrelated fields adds input and parsing work without helping either rule.",
    ],
    [
      "The generated `schema.graphql` is the local reference for valid input and output fields. Record the starter API version unchanged first. In the next checkpoint, align it to a supported version, refresh the schema through Shopify CLI and regenerate types before writing the custom targets. The app currently uses Admin API `2026-10`; the Function API version must be checked separately.",
      "Use the generated `schema.graphql` as the local reference for valid input and output fields. The configuration checkpoint sets Function API 2026-10 while preserving extension identity. Refresh that schema through Shopify CLI and regenerate types in your own linked app. The Admin API version is a separate setting, also currently 2026-10.",
    ],
    [
      "Amounts in this table are the subtotals supplied to the shipping target. They are not fabricated checkout results. The starter's demonstration tests are separate from these planned business cases.",
      "Amounts in this table are the subtotals supplied to the shipping target. They are expected business cases covered by local tests, not observed checkout results. The starter demonstration record remains separate.",
    ],
    [
      "Each row will become a JSON fixture or focused test. Test checkouts, configuration-change logs, bad-configuration behaviour and replay still need to be exercised on a development store.",
      "The kit and shipping fixtures and focused tests cover these cases locally. Test checkouts, live configuration-change logs, bad-configuration behaviour and replay still need to be exercised on a development store.",
    ],
    [
      "Only a total greater than the configured limit is excluded.",
      "Totals greater than the configured limit are excluded, apart from the insignificant IEEE-754 conversion roundoff detailed in Kit Deal shipping.",
    ],
    [
      "The shipping examples contain the queried discount fields and retain the empty result in `fixtures/run.expected.json`. The product target uses the kit examples described in `KIT_TIERS.md`.",
      "The shipping configuration probes contain the queried fields and an empty cart, retaining the result in `fixtures/run.expected.json`. The product target uses the kit examples described in `KIT_TIERS.md`; the complete shipping examples are described in `SHIPPING.md`.",
    ],
    [
      "Function code will retain only structural checks, unit conversions and the representation of a full shipping discount. It will not carry a hidden default copy of this offer.",
      "Function code retains only structural checks, unit conversions and the representation of a full shipping discount. It carries no hidden default copy of this offer.",
    ],
    [
      "The product target now applies the configured kit tier. Shipping eligibility is implemented in the following checkpoint.",
      "The product target applies the configured kit tier. The shipping target now checks the supplied subtotal, physical parcel weight and shipping methods using the same validated settings.",
    ],
    [
      "The product target now reads line IDs, merchandise type, product type and gift-card status. The shipping target still reads configuration only. The larger input table in Discount decisions remains the plan for the next targets. Add each group of fields when its rule starts reading them.",
      "The product target reads line IDs, merchandise type, product type and gift-card status. The shipping target reads the supplied subtotal and currency, line quantities, variant shipping flags and weights, plus delivery-option handles and methods. The input table in Discount decisions explains each field.",
    ],
    [
      "The shipping examples retain the empty result in `fixtures/run.expected.json`. The kit examples in Kit Deal tiers include product-discount outputs.",
      "The configuration-only shipping probes retain the empty result in `fixtures/run.expected.json`. The kit and shipping examples include their own expected discount outputs.",
    ],
    [
      "Use the numeric subtotal supplied to the shipping target. The threshold is checked after product-line discounts, including the kit discount, rather than against a separately reconstructed pre-discount amount. Confirm this lifecycle with a real checkout and retain that evidence.",
      "Use the numeric subtotal supplied to the shipping target, without subtracting the kit candidate a second time. A supplied R2,500 qualifies; R2,375 does not. Record the actual checkout input to establish which discounts Shopify already reflected in that subtotal.",
    ],
    [
      "The shipping target still returns no shipping operation. Weight-limited free shipping is the next checkpoint. This update creates no active automatic discount.",
      "The shipping target now implements weight-limited free shipping. The shipping walkthrough explains its query, boundary rules and fixtures. An active automatic discount still needs the later create/change workflow.",
    ],
    [
      "Combination behaviour, multiple shipping options and the post-kit subtotal decision need native evidence as well as unit tests.",
      "Combination behaviour, multiple shipping options and the discounts reflected in Shopify's supplied subtotal need native evidence as well as unit tests.",
    ],
    [
      "Only the first checkpoint is being prepared now. Keep native checkout results, successful deployment and replay marked pending until observed.",
      "The scaffold, shared validation, product tiers and shipping checkpoints are implemented. Create/change operations and native review remain. Keep native checkout results, successful deployment and replay marked pending until observed.",
    ],
  ];
  let readme = original;
  for (const [before, after] of replacements)
    readme = readme.replaceAll(before, after);
  if (!/^## Kit Deal shipping[\t ]*\r?$/m.test(readme))
    readme = `${readme.trimEnd()}\n\n${notes.trimEnd()}\n`;
  if (readme !== original) fs.writeFileSync(file, readme);
  return { changed: readme !== original };
}

module.exports = { prepareKitShipping };

if (require.main === module) {
  try {
    if (taskProcess.argv.length !== 2)
      throw new Error(
        "Run node scripts/prepare-kit-shipping.cjs from the app folder.",
      );
    const result = prepareKitShipping();
    console.log(
      `Prepared shipping README notes. Changed: ${result.changed}. App and extension registration preserved.`,
    );
  } catch (error) {
    console.error(error.message);
    taskProcess.exitCode = 1;
  }
}
