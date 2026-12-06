import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import cleanup from "../scripts/prepare-dashboard.cjs";

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spec-manager-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(root, "app/routes"), { recursive: true });
  const metadata = JSON.parse(
    fs.readFileSync(
      new URL("../scripts/starter-demo.json", import.meta.url),
      "utf8",
    ),
  );
  for (const name of Object.keys(metadata.files)) {
    const contents = `fixture for ${name}\n`;
    metadata.files[name] = createHash("sha256").update(contents).digest("hex");
    fs.writeFileSync(path.join(root, name), contents);
  }
  fs.writeFileSync(
    path.join(root, "scripts/starter-demo.json"),
    JSON.stringify(metadata),
  );
  const config = `client_id = "fixture-public-id"\nname = "My registered app"\n[access_scopes]\nscopes = "write_products"\n[webhooks]\napi_version = "2026-10"\n[[webhooks.subscriptions]]\ntopics = ["app/uninstalled"]\nuri = "/webhooks/app/uninstalled"\n${metadata.events}\n[build]\ninclude_config_on_deploy = true\n`;
  const pkg = {
    name: "my-generated-app",
    author: "Fixture author",
    dependencies: {
      "@shopify/shopify-app-react-router": "^3.0.1",
      "@shopify/cli": "5.0.1",
    },
    scripts: { build: "react-router build" },
  };
  fs.writeFileSync(path.join(root, "shopify.app.toml"), config);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(pkg));
  return { root, metadata, config, pkg };
}

test("cleanup preserves registration, webhooks, unrelated tables and package metadata", (t) => {
  const { root, config, pkg } = fixture(t);
  const result = cleanup.prepareDashboard(root);
  const updated = fs.readFileSync(path.join(root, "shopify.app.toml"), "utf8");
  const updatedPackage = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  assert.equal(
    updated,
    config.slice(0, config.indexOf("[events]")) +
      "[build]\ninclude_config_on_deploy = true\n",
  );
  assert.equal(updatedPackage.name, pkg.name);
  assert.equal(updatedPackage.author, pkg.author);
  assert.deepEqual(updatedPackage.dependencies, pkg.dependencies);
  assert.equal(updatedPackage.scripts.build, pkg.scripts.build);
  assert.ok(updatedPackage.scripts["test:dashboard"]);
  assert.equal(result.removedFiles.length, 2);
  assert.equal(result.removedEvents, true);
});

test("cleanup is idempotent and supports Windows line endings", (t) => {
  const { root, config } = fixture(t);
  fs.writeFileSync(
    path.join(root, "shopify.app.toml"),
    config.replace(/\n/g, "\r\n"),
  );
  cleanup.prepareDashboard(root);
  const first = fs.readFileSync(path.join(root, "shopify.app.toml"), "utf8");
  assert.deepEqual(cleanup.prepareDashboard(root), {
    removedFiles: [],
    removedEvents: false,
  });
  assert.equal(
    fs.readFileSync(path.join(root, "shopify.app.toml"), "utf8"),
    first,
  );
});

test("modified event subscriptions are refused before any files change", (t) => {
  const { root, config } = fixture(t);
  const modified = config.replace(
    'handle = "product-price-change"',
    'handle = "custom-event"',
  );
  fs.writeFileSync(path.join(root, "shopify.app.toml"), modified);
  const beforePackage = fs.readFileSync(
    path.join(root, "package.json"),
    "utf8",
  );
  assert.throws(
    () => cleanup.prepareDashboard(root),
    /differs from the starter/,
  );
  assert.equal(
    fs.readFileSync(path.join(root, "shopify.app.toml"), "utf8"),
    modified,
  );
  assert.equal(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
    beforePackage,
  );
  assert.equal(
    fs.existsSync(path.join(root, "app/routes/app.additional.tsx")),
    true,
  );
});

test("modified demo routes are preserved for manual review", (t) => {
  const { root, config } = fixture(t);
  fs.writeFileSync(
    path.join(root, "app/routes/app.additional.tsx"),
    "custom route\n",
  );
  assert.throws(() => cleanup.prepareDashboard(root), /was modified/);
  assert.equal(
    fs.readFileSync(path.join(root, "shopify.app.toml"), "utf8"),
    config,
  );
  assert.equal(
    fs.readFileSync(path.join(root, "app/routes/app.additional.tsx"), "utf8"),
    "custom route\n",
  );
});
