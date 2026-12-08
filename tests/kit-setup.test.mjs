import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  addDiscountScope,
  prepareKitDeal,
  recordStarter,
  starterFiles,
} = require("../scripts/prepare-kit-deal.cjs");

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-setup-"));
  fs.mkdirSync(path.join(root, "docs/discounts"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({
      name: "merchant-app",
      dependencies: { "@shopify/shopify-app-react-router": "^3.0.1" },
    }),
  );
  fs.writeFileSync(
    path.join(root, "README.md"),
    "# Merchant app\n\n## App decisions\n\nExisting choices.\n",
  );
  fs.writeFileSync(
    path.join(root, "docs/discounts/DECISIONS.md"),
    "## Discount decisions\n\nOffer plan.\n",
  );
  fs.writeFileSync(
    path.join(root, "shopify.app.toml"),
    'client_id = "synthetic-public-registration"\n\n[access_scopes]\nscopes = "write_products"\n\n[webhooks]\napi_version = "2026-10"\n',
  );
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
  return { root, cleanup };
}

function addSyntheticStarter(root) {
  const extension = path.join(root, "extensions/kit-deal");
  const files = {
    "package.json": '{"name":"kit-deal","scripts":{"test":"vitest run"}}\n',
    "schema.graphql":
      "schema { query: Input }\ntype Input { synthetic: String }\n",
    "shopify.extension.toml":
      'api_version = "2025-04"\n[[extensions]]\nhandle = "kit-deal"\ntype = "function"\n[[extensions.targeting]]\ntarget = "cart.lines.discounts.generate.run"\n[[extensions.targeting]]\ntarget = "cart.delivery-options.discounts.generate.run"\n',
    "src/index.js": "export {};\n",
    "src/cart_lines_discounts_generate_run.js":
      "export const syntheticLines = true;\n",
    "src/cart_lines_discounts_generate_run.graphql":
      "query Lines { synthetic }\n",
    "src/cart_delivery_options_discounts_generate_run.js":
      "export const syntheticDelivery = true;\n",
    "src/cart_delivery_options_discounts_generate_run.graphql":
      "query Delivery { synthetic }\n",
  };
  for (const [name, value] of Object.entries(files)) {
    const file = path.join(extension, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  }
  return extension;
}

test("discount scope addition preserves app identity, callbacks and webhook configuration", () => {
  const config =
    'client_id = "fixture-app"\napplication_url = "https://example.invalid"\n[access_scopes]\nscopes = "write_products"\n[auth]\nredirect_urls = ["https://example.invalid/auth/callback"]\n';
  assert.equal(
    addDiscountScope(config),
    config.replace('"write_products"', '"write_products,write_discounts"'),
  );
});

test("scope updates are idempotent and preserve CRLF and trailing comments", () => {
  const config =
    "[access_scopes]\r\nscopes = 'write_products' # keep\r\n[webhooks]\r\napi_version = '2026-10'\r\n";
  const changed = addDiscountScope(config);
  assert.ok(
    changed.includes("scopes = 'write_products,write_discounts' # keep\r\n"),
  );
  assert.equal(addDiscountScope(changed), changed);
});

test("preparation adds the decisions once and preserves package metadata and existing choices", () => {
  const { root, cleanup } = fixture();
  try {
    const pkg = fs.readFileSync(path.join(root, "package.json"));
    const original = fs.readFileSync(path.join(root, "README.md"), "utf8");
    fs.mkdirSync(path.join(root, ".github/workflows"), { recursive: true });
    const workflow =
      'name: Merchant checks\njobs:\n  check:\n    steps:\n      - run: npm ci --before="2026-11-22T00:00:00.000Z"\n';
    const workflowPath = path.join(root, ".github/workflows/ci.yml");
    fs.writeFileSync(workflowPath, workflow);
    assert.deepEqual(prepareKitDeal(root), {
      addedScope: true,
      addedDecisions: true,
    });
    assert.deepEqual(prepareKitDeal(root), {
      addedScope: false,
      addedDecisions: false,
    });
    assert.deepEqual(fs.readFileSync(path.join(root, "package.json")), pkg);
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    assert.ok(readme.startsWith(original.trimEnd()));
    assert.equal(readme.match(/## Discount decisions/g).length, 1);
    assert.equal(
      fs.readFileSync(workflowPath, "utf8"),
      workflow.replace("2026-11-22", "2026-11-24"),
    );
  } finally {
    cleanup();
  }
});

test("unexpected scopes are refused before the readme or configuration changes", () => {
  const { root, cleanup } = fixture();
  try {
    const file = path.join(root, "shopify.app.toml");
    const config = fs
      .readFileSync(file, "utf8")
      .replace("write_products", "write_products,read_orders");
    fs.writeFileSync(file, config);
    const readme = fs.readFileSync(path.join(root, "README.md"));
    assert.throws(() => prepareKitDeal(root), /Review the app's scopes/);
    assert.equal(fs.readFileSync(file, "utf8"), config);
    assert.deepEqual(fs.readFileSync(path.join(root, "README.md")), readme);
    assert.throws(
      () => addDiscountScope("[access_scopes]\n"),
      /single-line quoted/,
    );
  } finally {
    cleanup();
  }
});

test("a missing plan or wrong project is refused before any write", () => {
  const { root, cleanup } = fixture();
  try {
    const config = fs.readFileSync(path.join(root, "shopify.app.toml"));
    fs.unlinkSync(path.join(root, "docs/discounts/DECISIONS.md"));
    assert.throws(() => prepareKitDeal(root));
    assert.deepEqual(
      fs.readFileSync(path.join(root, "shopify.app.toml")),
      config,
    );
    fs.writeFileSync(path.join(root, "package.json"), '{"name":"unrelated"}');
    assert.throws(
      () => prepareKitDeal(root),
      /existing trailhead-spec-manager/,
    );
  } finally {
    cleanup();
  }
});

test("recording keeps the starter bytes, API version and original snapshot unchanged", () => {
  const { root, cleanup } = fixture();
  try {
    const extension = addSyntheticStarter(root);
    const before = starterFiles(extension);
    const recorded = recordStarter(root);
    assert.deepEqual(recorded.files, before);
    assert.equal(recorded.generatedApiVersion, "2025-04");
    assert.equal(recorded.installBefore, "2026-11-24T00:00:00.000Z");
    assert.deepEqual(starterFiles(extension), before);
    const snapshot = fs.readFileSync(
      path.join(root, "docs/discounts/starter-manifest.json"),
    );
    assert.deepEqual(recordStarter(root), recorded);
    assert.deepEqual(
      fs.readFileSync(path.join(root, "docs/discounts/starter-manifest.json")),
      snapshot,
    );
  } finally {
    cleanup();
  }
});

test("changed starter source cannot silently replace the original snapshot", () => {
  const { root, cleanup } = fixture();
  try {
    const extension = addSyntheticStarter(root);
    recordStarter(root);
    const manifest = path.join(root, "docs/discounts/starter-manifest.json");
    const before = fs.readFileSync(manifest);
    fs.appendFileSync(
      path.join(extension, "src/index.js"),
      "export const changed = true;\n",
    );
    assert.throws(() => recordStarter(root), /not overwritten/);
    assert.deepEqual(fs.readFileSync(manifest), before);
  } finally {
    cleanup();
  }
});

test("incomplete or wrong-target extensions do not receive a starter snapshot", () => {
  const { root, cleanup } = fixture();
  try {
    assert.throws(
      () => recordStarter(root),
      /Generate the JavaScript discount template first/,
    );
    const extension = addSyntheticStarter(root);
    const config = path.join(extension, "shopify.extension.toml");
    fs.writeFileSync(
      config,
      fs
        .readFileSync(config, "utf8")
        .replace(
          "cart.delivery-options.discounts.generate.run",
          "not-a-discount-target",
        ),
    );
    assert.throws(() => recordStarter(root), /missing cart.delivery-options/);
    assert.equal(
      fs.existsSync(path.join(root, "docs/discounts/starter-manifest.json")),
      false,
    );
  } finally {
    cleanup();
  }
});
