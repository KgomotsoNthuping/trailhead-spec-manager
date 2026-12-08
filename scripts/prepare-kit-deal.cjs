const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");

const CUTOFF = "2026-11-24T00:00:00.000Z";
const CLI_VERSION = "5.0.1";

function requireApp(root) {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  if (!pkg.dependencies?.["@shopify/shopify-app-react-router"])
    throw new Error("Run this from your existing trailhead-spec-manager app.");
  return pkg;
}

function addDiscountScope(config) {
  const table =
    /^\[access_scopes\][^\r\n]*\r?\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(
      config,
    );
  if (!table) throw new Error("The access_scopes table could not be found.");
  const setting = /^([\t ]*scopes[\t ]*=[\t ]*)(["'])([^\r\n]*?)\2/m.exec(
    table[1],
  );
  if (!setting)
    throw new Error(
      "Use a single-line quoted scopes setting before preparing the discount.",
    );
  const scopes = setting[3]
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (
    !scopes.includes("write_products") ||
    scopes.some(
      (scope) => !["write_products", "write_discounts"].includes(scope),
    )
  )
    throw new Error(
      "Review the app's scopes first. This project uses write_products and write_discounts only.",
    );
  if (scopes.includes("write_discounts")) return config;
  const start = table.index + table[0].indexOf(table[1]) + setting.index;
  const replacement = `${setting[1]}${setting[2]}${[...scopes, "write_discounts"].join(",")}${setting[2]}`;
  return (
    config.slice(0, start) +
    replacement +
    config.slice(start + setting[0].length)
  );
}

function prepareKitDeal(root = taskProcess.cwd()) {
  requireApp(root);
  const configPath = path.join(root, "shopify.app.toml");
  const readmePath = path.join(root, "README.md");
  const originalConfig = fs.readFileSync(configPath, "utf8");
  const originalReadme = fs.readFileSync(readmePath, "utf8");
  const config = addDiscountScope(originalConfig);
  const decisions = fs.readFileSync(
    path.join(root, "docs/discounts/DECISIONS.md"),
    "utf8",
  );
  if (!decisions.startsWith("## Discount decisions\n"))
    throw new Error(
      "The discount decisions document is missing its expected heading.",
    );
  let readme = /^## Discount decisions[\t ]*\r?$/m.test(originalReadme)
    ? originalReadme
    : `${originalReadme.trimEnd()}\n\n${decisions.trimEnd()}\n`;
  readme = readme.replace(
    "The current suite has 70 tests.",
    "The core specification suite has 70 tests; kit setup adds 8 more.",
  );
  readme = readme.replaceAll(
    '--before="2026-11-22T00:00:00.000Z"',
    `--before="${CUTOFF}"`,
  );
  const workflowPath = path.join(root, ".github/workflows/ci.yml");
  const originalWorkflow = fs.existsSync(workflowPath)
    ? fs.readFileSync(workflowPath, "utf8")
    : null;
  const workflow = originalWorkflow?.replace(
    'npm ci --before="2026-11-22T00:00:00.000Z"',
    `npm ci --before="${CUTOFF}"`,
  );
  if (config !== originalConfig) fs.writeFileSync(configPath, config);
  if (readme !== originalReadme) fs.writeFileSync(readmePath, readme);
  if (workflow !== undefined && workflow !== originalWorkflow)
    fs.writeFileSync(workflowPath, workflow);
  return {
    addedScope: config !== originalConfig,
    addedDecisions: readme !== originalReadme,
  };
}

function starterFiles(root) {
  const result = {};
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (["node_modules", "dist", "generated", ".git"].includes(entry.name))
        continue;
      const file = path.join(directory, entry.name);
      if (entry.isSymbolicLink())
        throw new Error(
          "Unexpected link in the extension; review it before recording.",
        );
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile())
        result[path.relative(root, file).split(path.sep).join("/")] =
          createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    }
  }
  visit(root);
  return Object.fromEntries(
    Object.entries(result).sort(([left], [right]) => left.localeCompare(right)),
  );
}

function recordStarter(root = taskProcess.cwd()) {
  requireApp(root);
  const extension = path.join(root, "extensions/kit-deal");
  const required = [
    "package.json",
    "shopify.extension.toml",
    "schema.graphql",
    "src/index.js",
    "src/cart_lines_discounts_generate_run.js",
    "src/cart_lines_discounts_generate_run.graphql",
    "src/cart_delivery_options_discounts_generate_run.js",
    "src/cart_delivery_options_discounts_generate_run.graphql",
  ];
  for (const name of required) {
    if (!fs.existsSync(path.join(extension, name)))
      throw new Error(
        `Missing extensions/kit-deal/${name}. Generate the JavaScript discount template first.`,
      );
  }
  const config = fs.readFileSync(
    path.join(extension, "shopify.extension.toml"),
    "utf8",
  );
  if (
    !/^\s*handle\s*=\s*"kit-deal"\s*$/m.test(config) ||
    !/^\s*type\s*=\s*"function"\s*$/m.test(config)
  )
    throw new Error("The generated extension must be the kit-deal function.");
  for (const target of [
    "cart.lines.discounts.generate.run",
    "cart.delivery-options.discounts.generate.run",
  ]) {
    if (!config.includes(`target = "${target}"`))
      throw new Error(`The generated extension is missing ${target}.`);
  }
  const apiVersion = /^\s*api_version\s*=\s*"([^"\r\n]+)"/m.exec(config)?.[1];
  if (!apiVersion)
    throw new Error("The generated extension has no API version.");
  const files = starterFiles(extension);
  const reportPath = path.join(root, "docs/discounts/starter-manifest.json");
  if (fs.existsSync(reportPath)) {
    const existing = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    if (JSON.stringify(existing.files) !== JSON.stringify(files))
      throw new Error(
        "The extension changed after its starter snapshot. Keep that snapshot and review the diff; it was not overwritten.",
      );
    return existing;
  }
  const report = {
    extension: "kit-deal",
    template: "discount",
    language: "JavaScript",
    requiredCli: CLI_VERSION,
    installBefore: CUTOFF,
    generatedApiVersion: apiVersion,
    provenance:
      "Snapshot of the local CLI-generated extension; this helper does not edit extension files.",
    files,
    liveCheckout: "Pending",
  };
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

function checkCli() {
  const result = spawnSync(
    taskProcess.platform === "win32" ? "shopify.cmd" : "shopify",
    ["version"],
    {
      encoding: "utf8",
      shell: taskProcess.platform === "win32",
      env: { ...taskProcess.env, SHOPIFY_CLI_NO_ANALYTICS: "1" },
    },
  );
  if (result.error || result.status !== 0)
    throw new Error(
      "Shopify CLI could not run. Install @shopify/cli@5.0.1 and retry.",
    );
  const version = result.stdout.trim().match(/\b\d+\.\d+\.\d+\b/)?.[0];
  if (version !== CLI_VERSION)
    throw new Error(
      `Shopify CLI must be ${CLI_VERSION}; found ${version ?? "an unreadable version"}. Disable auto-upgrade and install the pinned version.`,
    );
}

module.exports = {
  addDiscountScope,
  prepareKitDeal,
  recordStarter,
  starterFiles,
};

if (require.main === module) {
  try {
    const mode = taskProcess.argv[2];
    if (taskProcess.argv.length > 3 || (mode && mode !== "--record"))
      throw new Error(
        "Run node scripts/prepare-kit-deal.cjs, or add --record after generating the extension.",
      );
    checkCli();
    if (mode === "--record") {
      const result = recordStarter();
      console.log(
        `Recorded ${Object.keys(result.files).length} unchanged starter files. Generated API: ${result.generatedApiVersion}.`,
      );
      console.log(
        "Keep this first extension commit unchanged. API/schema updates and the kit rules come next.",
      );
    } else {
      const result = prepareKitDeal();
      console.log(
        `Prepared discount decisions and scope. Added decisions: ${result.addedDecisions}; added write_discounts: ${result.addedScope}.`,
      );
      console.log(
        "Generate the kit-deal JavaScript discount extension next, then run this helper with --record.",
      );
    }
  } catch (error) {
    console.error(error.message);
    taskProcess.exitCode = 1;
  }
}
