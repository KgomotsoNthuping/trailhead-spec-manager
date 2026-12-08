const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");
const { createHash } = require("node:crypto");

function updateKitDeal(root = taskProcess.cwd()) {
  const rootPackage = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  if (!rootPackage.dependencies?.["@shopify/shopify-app-react-router"])
    throw new Error("Run this from your existing trailhead-spec-manager app.");
  const extension = path.join(root, "extensions/kit-deal");
  const configPath = path.join(extension, "shopify.extension.toml");
  const packagePath = path.join(extension, "package.json");
  const snapshotPath = path.join(root, "docs/discounts/starter-manifest.json");
  for (const file of [configPath, packagePath, snapshotPath]) {
    if (!fs.existsSync(file))
      throw new Error(
        "Generate and record the unchanged kit-deal extension from the starter checkpoint first.",
      );
  }
  for (const name of [
    "configuration.js",
    "run-context.js",
    "configuration.test.mjs",
    "run-context.test.mjs",
  ]) {
    if (!fs.existsSync(path.join(extension, "src", name)))
      throw new Error(
        "Copy the complete configuration update into the app before preparing its metadata.",
      );
  }
  const originalConfig = fs.readFileSync(configPath, "utf8");
  const originalPackage = fs.readFileSync(packagePath, "utf8");
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
  if (snapshot.extension !== "kit-deal" || !snapshot.files)
    throw new Error(
      "The original kit-deal starter snapshot could not be read.",
    );
  if (
    !/^[\t ]*handle[\t ]*=[\t ]*"kit-deal"[\t ]*\r?$/m.test(originalConfig) ||
    !/^[\t ]*type[\t ]*=[\t ]*"function"[\t ]*\r?$/m.test(originalConfig)
  )
    throw new Error("The existing extension must be the kit-deal function.");
  const versions = [
    ...originalConfig.matchAll(
      /^([\t ]*api_version[\t ]*=[\t ]*)(["'])([^"'\r\n]+)\2/gm,
    ),
  ];
  if (versions.length !== 1)
    throw new Error("Review the extension's API version before updating it.");
  for (const target of [
    "cart.lines.discounts.generate.run",
    "cart.delivery-options.discounts.generate.run",
  ]) {
    if (!originalConfig.includes(`target = "${target}"`))
      throw new Error(`The extension is missing ${target}.`);
  }
  for (const entry of [
    "cart-lines-discounts-generate-run",
    "cart-delivery-options-discounts-generate-run",
  ]) {
    if (!originalConfig.includes(`export = "${entry}"`))
      throw new Error(`The extension needs the generated ${entry} export.`);
  }
  const packageJson = JSON.parse(originalPackage);
  if (
    packageJson.codegen?.schema !== "schema.graphql" ||
    !packageJson.codegen?.generates
  )
    throw new Error(
      "Keep the generated Function codegen settings before applying this update.",
    );
  const retire = [
    "src/cart_lines_discounts_generate_run.test.js",
    "src/cart_delivery_options_discounts_generate_run.test.js",
    "vite.config.js",
  ];
  const removed = [];
  for (const name of retire) {
    const file = path.join(extension, name);
    if (!fs.existsSync(file)) continue;
    const hash = createHash("sha256")
      .update(fs.readFileSync(file))
      .digest("hex");
    if (snapshot.files[name] !== hash)
      throw new Error(
        `${name} differs from the recorded starter. Review that customized file first; metadata was not changed.`,
      );
    removed.push(name);
  }
  const readmePath = path.join(root, "README.md");
  const originalReadme = fs.readFileSync(readmePath, "utf8");
  const notes = fs.readFileSync(
    path.join(root, "docs/discounts/CONFIGURATION.md"),
    "utf8",
  );
  if (!notes.startsWith("## Kit Deal configuration\n"))
    throw new Error(
      "The configuration walkthrough is missing its expected heading.",
    );
  const readme = /^## Kit Deal configuration[\t ]*\r?$/m.test(originalReadme)
    ? originalReadme
    : `${originalReadme.trimEnd()}\n\n${notes.trimEnd()}\n`;
  packageJson.type = "module";
  packageJson.scripts = {
    ...packageJson.scripts,
    test: "node --test src/*.test.mjs",
    "test:watch": "node --test --watch src/*.test.mjs",
  };
  if (packageJson.devDependencies?.vitest) {
    delete packageJson.devDependencies.vitest;
    if (!Object.keys(packageJson.devDependencies).length)
      delete packageJson.devDependencies;
  }
  const config = originalConfig.replace(
    versions[0][0],
    `${versions[0][1]}${versions[0][2]}2026-10${versions[0][2]}`,
  );
  const nextPackage = `${JSON.stringify(packageJson, null, 2)}\n`;
  if (config !== originalConfig) fs.writeFileSync(configPath, config);
  if (nextPackage !== originalPackage)
    fs.writeFileSync(packagePath, nextPackage);
  if (readme !== originalReadme) fs.writeFileSync(readmePath, readme);
  for (const name of removed) fs.unlinkSync(path.join(extension, name));
  return {
    apiVersion: "2026-10",
    identityPreserved: true,
    retiredFiles: removed,
  };
}

module.exports = { updateKitDeal };

if (require.main === module) {
  try {
    if (taskProcess.argv.length !== 2)
      throw new Error(
        "Run node scripts/update-kit-deal.cjs from the app folder.",
      );
    const result = updateKitDeal();
    console.log(
      `Prepared Function API ${result.apiVersion}. Extension handle and UID preserved.`,
    );
    console.log(
      `Removed ${result.retiredFiles.length} unchanged Vitest starter files. Function tests now use Node's built-in runner.`,
    );
    console.log(
      "Install with the pinned cutoff, refresh the Function schema and generate types in your linked development app.",
    );
  } catch (error) {
    console.error(error.message);
    taskProcess.exitCode = 1;
  }
}
