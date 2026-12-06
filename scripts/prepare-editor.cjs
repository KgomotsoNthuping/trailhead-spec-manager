const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");

function prepareEditor(root = taskProcess.cwd()) {
  const file = path.join(root, "package.json");
  const packageJson = JSON.parse(fs.readFileSync(file, "utf8"));
  if (
    !packageJson.dependencies?.["@shopify/shopify-app-react-router"] ||
    packageJson.devDependencies?.["@shopify/polaris-types"] !== "1.0.1"
  ) {
    throw new Error(
      "Run this from the existing app with the pinned Polaris starter.",
    );
  }
  const command = "node --experimental-strip-types --test tests/*.test.mjs";
  if (packageJson.scripts?.test && packageJson.scripts.test !== command)
    throw new Error(
      "A different test command exists. Review it before changing package scripts.",
    );
  packageJson.scripts = { ...packageJson.scripts, test: command };
  fs.writeFileSync(file, `${JSON.stringify(packageJson, null, 2)}\n`);
}

module.exports = { prepareEditor };
if (require.main === module) {
  try {
    prepareEditor();
    console.log(
      "Prepared npm test. App registration and dependencies preserved.",
    );
  } catch (error) {
    console.error(error.message);
    taskProcess.exitCode = 1;
  }
}
