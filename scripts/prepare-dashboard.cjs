const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");
const { createHash } = require("node:crypto");

function normalize(text) {
  return text.replace(/^\s*#.*$/gm, "").replace(/\s+/g, "");
}

function removeDemoEvents(config, expected) {
  const match = /^[\t ]*\[events\][\t ]*(?:#[^\r\n]*)?\r?$/m.exec(config);
  if (!match) return config;
  let end = config.length;
  const headers = /^[\t ]*\[{1,2}([^\]\r\n]+)\]{1,2}[\t ]*(?:#[^\r\n]*)?\r?$/gm;
  headers.lastIndex = match.index + match[0].length;
  let next;
  while ((next = headers.exec(config))) {
    if (!next[1].startsWith("events.")) {
      end = next.index;
      break;
    }
  }
  if (normalize(config.slice(match.index, end)) !== normalize(expected)) {
    throw new Error(
      "The events configuration differs from the starter. Review the price-change demo manually; no files were changed.",
    );
  }
  return config.slice(0, match.index) + config.slice(end);
}

function prepareDashboard(root = taskProcess.cwd()) {
  const packagePath = path.join(root, "package.json");
  const configPath = path.join(root, "shopify.app.toml");
  const metadata = JSON.parse(
    fs.readFileSync(path.join(root, "scripts/starter-demo.json"), "utf8"),
  );
  const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
  if (!packageJson.dependencies?.["@shopify/shopify-app-react-router"]) {
    throw new Error(
      "Run this command from the trailhead-spec-manager app folder.",
    );
  }
  const originalConfig = fs.readFileSync(configPath, "utf8");
  const config = removeDemoEvents(originalConfig, metadata.events);
  if (/^\s*uri\s*=\s*["']\/webhooks\/products\/update["']/m.test(config)) {
    throw new Error(
      "The product webhook is still in use. Review its subscription before removing the demo; no files were changed.",
    );
  }
  const command = "node --experimental-strip-types --test tests/*.test.mjs";
  if (
    packageJson.scripts?.["test:dashboard"] &&
    packageJson.scripts["test:dashboard"] !== command
  ) {
    throw new Error(
      "A different test:dashboard command already exists; no files were changed.",
    );
  }
  const toRemove = [];
  for (const [name, expectedHash] of Object.entries(metadata.files)) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    const contents = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    if (createHash("sha256").update(contents).digest("hex") !== expectedHash) {
      throw new Error(
        `${name} was modified. Review it manually before removing it; no files were changed.`,
      );
    }
    toRemove.push(name);
  }
  packageJson.scripts = { ...packageJson.scripts, "test:dashboard": command };
  if (config !== originalConfig) fs.writeFileSync(configPath, config);
  fs.writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  for (const name of toRemove) fs.unlinkSync(path.join(root, name));
  return { removedFiles: toRemove, removedEvents: config !== originalConfig };
}

module.exports = { prepareDashboard };

if (require.main === module) {
  try {
    const result = prepareDashboard();
    console.log(
      `Removed ${result.removedFiles.length} starter demo files. Price-change subscription removed: ${result.removedEvents}.`,
    );
    console.log(
      "Prepared npm run test:dashboard. App registration and package dependencies preserved.",
    );
  } catch (error) {
    console.error(error.message);
    taskProcess.exitCode = 1;
  }
}
