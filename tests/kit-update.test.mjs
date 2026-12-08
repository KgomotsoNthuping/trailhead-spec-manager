import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { updateKitDeal } = require("../scripts/update-kit-deal.cjs");

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-update-"));
  const extension = path.join(root, "extensions/kit-deal");
  fs.mkdirSync(path.join(extension, "src"), { recursive: true });
  for (const name of [
    "configuration.js",
    "run-context.js",
    "configuration.test.mjs",
    "run-context.test.mjs",
  ])
    fs.writeFileSync(path.join(extension, "src", name), "export {};\n");
  fs.mkdirSync(path.join(root, "docs/discounts"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({
      name: "fixture-app",
      dependencies: { "@shopify/shopify-app-react-router": "^3.0.1" },
    }),
  );
  fs.writeFileSync(
    path.join(root, "shopify.app.toml"),
    'client_id = "synthetic-app"\n[access_scopes]\nscopes = "write_products,write_discounts"\n',
  );
  fs.writeFileSync(
    path.join(root, "README.md"),
    "# Existing app\n\n## App decisions\nKeep these.\n\n## Discount decisions\nKeep these too.\n",
  );
  fs.writeFileSync(
    path.join(root, "docs/discounts/CONFIGURATION.md"),
    "## Kit Deal configuration\n\nCurrent settings checks.\n",
  );
  fs.writeFileSync(
    path.join(extension, "shopify.extension.toml"),
    'api_version = "2025-04"\n\n[[extensions]]\nname = "t:name"\nhandle = "kit-deal"\nuid = "synthetic-kit-uid"\ntype = "function"\n\n[[extensions.targeting]]\ntarget = "cart.lines.discounts.generate.run"\nexport = "cart-lines-discounts-generate-run"\n\n[[extensions.targeting]]\ntarget = "cart.delivery-options.discounts.generate.run"\nexport = "cart-delivery-options-discounts-generate-run"\n\n[extensions.build]\ncommand = ""\npath = "dist/function.wasm"\n',
  );
  const pkg = {
    name: "kit-deal",
    license: "UNLICENSED",
    scripts: {
      typegen: "shopify app function typegen",
      build: "shopify app function build",
      test: "vitest run",
      custom: "keep-me",
    },
    codegen: {
      schema: "schema.graphql",
      documents: "src/*.graphql",
      generates: {
        "./generated/api.ts": {
          plugins: ["typescript", "typescript-operations"],
        },
      },
    },
    dependencies: { "@shopify/shopify_function": "~1.0.0" },
    devDependencies: { vitest: "^0.29.8", anotherTool: "1.0.0" },
  };
  fs.writeFileSync(path.join(extension, "package.json"), JSON.stringify(pkg));
  const files = {};
  for (const name of [
    "src/cart_lines_discounts_generate_run.test.js",
    "src/cart_delivery_options_discounts_generate_run.test.js",
    "vite.config.js",
  ]) {
    const value = `export const fixture = ${JSON.stringify(name)};\n`;
    fs.writeFileSync(path.join(extension, name), value);
    files[name] = createHash("sha256").update(value).digest("hex");
  }
  fs.writeFileSync(
    path.join(root, "docs/discounts/starter-manifest.json"),
    JSON.stringify({ extension: "kit-deal", files }),
  );
  return {
    root,
    extension,
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test("metadata update changes API and test scripts while preserving identity and app data", () => {
  const { root, extension, cleanup } = fixture();
  try {
    const configPath = path.join(extension, "shopify.extension.toml");
    const originalConfig = fs.readFileSync(configPath, "utf8");
    const rootPackage = fs.readFileSync(path.join(root, "package.json"));
    const appConfig = fs.readFileSync(path.join(root, "shopify.app.toml"));
    const snapshot = fs.readFileSync(
      path.join(root, "docs/discounts/starter-manifest.json"),
    );
    const originalReadme = fs.readFileSync(
      path.join(root, "README.md"),
      "utf8",
    );
    const originalPackage = JSON.parse(
      fs.readFileSync(path.join(extension, "package.json"), "utf8"),
    );
    const result = updateKitDeal(root);
    assert.equal(result.apiVersion, "2026-10");
    assert.equal(
      fs.readFileSync(configPath, "utf8"),
      originalConfig.replace("2025-04", "2026-10"),
    );
    assert.deepEqual(
      fs.readFileSync(path.join(root, "package.json")),
      rootPackage,
    );
    assert.deepEqual(
      fs.readFileSync(path.join(root, "shopify.app.toml")),
      appConfig,
    );
    assert.deepEqual(
      fs.readFileSync(path.join(root, "docs/discounts/starter-manifest.json")),
      snapshot,
    );
    const pkg = JSON.parse(
      fs.readFileSync(path.join(extension, "package.json"), "utf8"),
    );
    assert.deepEqual(pkg.dependencies, originalPackage.dependencies);
    assert.deepEqual(pkg.codegen, originalPackage.codegen);
    assert.equal(pkg.scripts.custom, "keep-me");
    assert.equal(pkg.type, "module");
    assert.equal(pkg.scripts.test, "node --test src/*.test.mjs");
    assert.deepEqual(pkg.devDependencies, { anotherTool: "1.0.0" });
    assert.ok(
      fs
        .readFileSync(path.join(root, "README.md"), "utf8")
        .startsWith(originalReadme.trimEnd()),
    );
    assert.equal(result.retiredFiles.length, 3);
  } finally {
    cleanup();
  }
});

test("metadata update is idempotent and retains CRLF in extension TOML", () => {
  const { root, extension, cleanup } = fixture();
  try {
    const file = path.join(extension, "shopify.extension.toml");
    fs.writeFileSync(
      file,
      fs.readFileSync(file, "utf8").replaceAll("\n", "\r\n"),
    );
    updateKitDeal(root);
    const config = fs.readFileSync(file);
    const pkg = fs.readFileSync(path.join(extension, "package.json"));
    const readme = fs.readFileSync(path.join(root, "README.md"));
    const again = updateKitDeal(root);
    assert.deepEqual(again.retiredFiles, []);
    assert.deepEqual(fs.readFileSync(file), config);
    assert.deepEqual(
      fs.readFileSync(path.join(extension, "package.json")),
      pkg,
    );
    assert.deepEqual(fs.readFileSync(path.join(root, "README.md")), readme);
    assert.ok(config.toString().includes('api_version = "2026-10"\r\n'));
  } finally {
    cleanup();
  }
});

test("a customized starter test is retained and blocks all metadata writes", () => {
  const { root, extension, cleanup } = fixture();
  try {
    const source = path.join(
      extension,
      "src/cart_lines_discounts_generate_run.test.js",
    );
    fs.appendFileSync(source, "export const customized = true;\n");
    const config = fs.readFileSync(
      path.join(extension, "shopify.extension.toml"),
    );
    const pkg = fs.readFileSync(path.join(extension, "package.json"));
    const readme = fs.readFileSync(path.join(root, "README.md"));
    assert.throws(() => updateKitDeal(root), /customized file first/);
    assert.deepEqual(
      fs.readFileSync(path.join(extension, "shopify.extension.toml")),
      config,
    );
    assert.deepEqual(
      fs.readFileSync(path.join(extension, "package.json")),
      pkg,
    );
    assert.deepEqual(fs.readFileSync(path.join(root, "README.md")), readme);
    assert.ok(fs.readFileSync(source, "utf8").includes("customized"));
  } finally {
    cleanup();
  }
});

test("a missing starter snapshot cannot be replaced by a fabricated identity", () => {
  const { root, extension, cleanup } = fixture();
  try {
    fs.unlinkSync(path.join(root, "docs/discounts/starter-manifest.json"));
    const config = fs.readFileSync(
      path.join(extension, "shopify.extension.toml"),
    );
    assert.throws(() => updateKitDeal(root), /starter checkpoint first/);
    assert.deepEqual(
      fs.readFileSync(path.join(extension, "shopify.extension.toml")),
      config,
    );
  } finally {
    cleanup();
  }
});

test("a mismatching handle or export is refused without changing package metadata", () => {
  const { root, extension, cleanup } = fixture();
  try {
    const file = path.join(extension, "shopify.extension.toml");
    const config = fs.readFileSync(file, "utf8");
    const pkg = fs.readFileSync(path.join(extension, "package.json"));
    fs.writeFileSync(
      file,
      config.replace('handle = "kit-deal"', 'handle = "different"'),
    );
    assert.throws(() => updateKitDeal(root), /kit-deal function/);
    fs.writeFileSync(
      file,
      config.replace(
        'export = "cart-lines-discounts-generate-run"',
        'export = "unknown-export"',
      ),
    );
    assert.throws(() => updateKitDeal(root), /generated cart-lines/);
    assert.deepEqual(
      fs.readFileSync(path.join(extension, "package.json")),
      pkg,
    );
  } finally {
    cleanup();
  }
});

test("missing codegen settings are refused before file deletion", () => {
  const { root, extension, cleanup } = fixture();
  try {
    const file = path.join(extension, "package.json");
    const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
    delete pkg.codegen;
    fs.writeFileSync(file, JSON.stringify(pkg));
    assert.throws(() => updateKitDeal(root), /codegen settings/);
    assert.ok(fs.existsSync(path.join(extension, "vite.config.js")));
  } finally {
    cleanup();
  }
});
