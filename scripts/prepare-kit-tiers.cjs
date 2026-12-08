const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");

function prepareKitTiers(root = taskProcess.cwd()) {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  if (!pkg.dependencies?.["@shopify/shopify-app-react-router"])
    throw new Error("Run this from your existing trailhead-spec-manager app.");
  if (
    !fs.existsSync(
      path.join(root, "extensions/kit-deal/src/kit-discount.test.mjs"),
    )
  )
    throw new Error(
      "Copy the complete kit-tier update into the app before preparing its README.",
    );
  const notes = fs.readFileSync(
    path.join(root, "docs/discounts/KIT_TIERS.md"),
    "utf8",
  );
  if (!notes.startsWith("## Kit Deal tiers\n"))
    throw new Error("The kit-tier walkthrough is incomplete.");
  const file = path.join(root, "README.md");
  const original = fs.readFileSync(file, "utf8");
  let readme = original
    .replace(
      "They currently return `operations: []` even for valid settings. Product tiers and shipping eligibility are implemented in the following checkpoints.",
      "The product target now applies the configured kit tier. Shipping eligibility is implemented in the following checkpoint.",
    )
    .replace("### Current query contract", "### Shared configuration fields")
    .replace(
      "No cart, product, customer or delivery fields are queried yet.",
      "The product target now reads line IDs, merchandise type, product type and gift-card status. The shipping target still reads configuration only.",
    )
    .replace(
      "Both currently expect the same empty operation list in `fixtures/run.expected.json`.",
      "The shipping examples retain the empty result in `fixtures/run.expected.json`. The kit examples in Kit Deal tiers include product-discount outputs.",
    )
    .replace(
      "--input fixtures/run.valid.json --export cart-lines-discounts-generate-run",
      "--input fixtures/kit.valid.json --export cart-lines-discounts-generate-run",
    );
  if (!/^## Kit Deal tiers[\t ]*\r?$/m.test(readme))
    readme = `${readme.trimEnd()}\n\n${notes.trimEnd()}\n`;
  if (readme !== original) fs.writeFileSync(file, readme);
  return { changed: readme !== original };
}

module.exports = { prepareKitTiers };

if (require.main === module) {
  try {
    if (taskProcess.argv.length !== 2)
      throw new Error(
        "Run node scripts/prepare-kit-tiers.cjs from the app folder.",
      );
    const result = prepareKitTiers();
    console.log(
      `Prepared kit-tier README notes. Changed: ${result.changed}. App and extension registration preserved.`,
    );
  } catch (error) {
    console.error(error.message);
    taskProcess.exitCode = 1;
  }
}
