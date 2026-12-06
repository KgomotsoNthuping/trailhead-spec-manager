import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { specFormEntries } from "../app/lib/spec-validation.ts";
import {
  saveProductSpecifications,
  SET_SPECIFICATIONS_MUTATION,
  DELETE_SPECIFICATIONS_MUTATION,
} from "../app/models/save-specs.server.ts";
import {
  definitions,
  fakeSpecAdmin,
  input,
  product,
} from "./spec-fixtures.mjs";
import editorSetup from "../scripts/prepare-editor.cjs";

const id = "gid://shopify/Product/7";

test("a valid save uses one variable-based set and confirms the saved product", async () => {
  const fixture = fakeSpecAdmin();
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(
      input({ weightValue: "600", materials: [" Nylon ", "nylon", "Mesh"] }),
    ),
  );
  assert.equal(result.result.ok, true);
  assert.equal(result.result.current.weight, "600 g");
  assert.deepEqual(result.result.input.materials, ["Nylon", "Mesh"]);
  assert.equal(fixture.writes().length, 1);
  assert.equal(fixture.writes()[0].query, SET_SPECIFICATIONS_MUTATION);
  assert.ok(
    fixture
      .writes()[0]
      .variables.metafields.every(
        (field) =>
          field.ownerId === id &&
          field.namespace === "custom" &&
          typeof field.value === "string",
      ),
  );
});

test("cleared fields are deleted after a successful set instead of written as blanks", async () => {
  const fixture = fakeSpecAdmin();
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(input({ weightValue: "", materials: [] })),
  );
  assert.equal(result.result.ok, true);
  const writes = fixture.writes();
  assert.deepEqual(
    writes.map((item) => item.query),
    [SET_SPECIFICATIONS_MUTATION, DELETE_SPECIFICATIONS_MUTATION],
  );
  assert.deepEqual(
    writes[0].variables.metafields.map((item) => item.key),
    ["waterproof_rating"],
  );
  assert.deepEqual(
    writes[1].variables.metafields.map((item) => item.key),
    ["weight", "materials"],
  );
  assert.equal(fixture.current().weight, null);
  assert.equal(fixture.current().materials, null);
});

test("clearing every field skips set and already-empty products need no mutation", async () => {
  const cleared = specFormEntries(
    input({ weightValue: "", waterproofRating: "", materials: [] }),
  );
  const first = fakeSpecAdmin();
  assert.equal(
    (await saveProductSpecifications(first.admin, id, cleared)).result.ok,
    true,
  );
  assert.deepEqual(
    first.writes().map((item) => item.query),
    [DELETE_SPECIFICATIONS_MUTATION],
  );
  const empty = fakeSpecAdmin({
    product: {
      ...product(),
      weight: null,
      waterproofRating: null,
      materials: null,
    },
  });
  assert.equal(
    (await saveProductSpecifications(empty.admin, id, cleared)).result.ok,
    true,
  );
  assert.equal(empty.writes().length, 0);
});

test("negative weight, invalid rating and forged fields never reach a mutation", async () => {
  for (const entries of [
    specFormEntries(input({ weightValue: "-60" })),
    specFormEntries(input({ waterproofRating: "Invented" })),
    [...specFormEntries(input()), ["namespace", "$app"]],
  ]) {
    const fixture = fakeSpecAdmin();
    const result = await saveProductSpecifications(fixture.admin, id, entries);
    assert.equal(result.result.ok, false);
    assert.equal(fixture.writes().length, 0);
  }
});

test("the save action reads changed rating choices before each submission", async () => {
  const changed = definitions();
  changed.rating.validations[0].value = '["Stormproof"]';
  const rejected = fakeSpecAdmin({ definitions: changed });
  assert.ok(
    (
      await saveProductSpecifications(
        rejected.admin,
        id,
        specFormEntries(input()),
      )
    ).result.errors.waterproofRating,
  );
  assert.equal(rejected.writes().length, 0);
  const accepted = fakeSpecAdmin({ definitions: changed });
  assert.equal(
    (
      await saveProductSpecifications(
        accepted.admin,
        id,
        specFormEntries(input({ waterproofRating: "Stormproof" })),
      )
    ).result.ok,
    true,
  );
});

test("a set refusal maps its submitted index to the correct field and skips deletion", async () => {
  const fixture = fakeSpecAdmin({
    setErrors: [
      {
        field: ["metafields", "0", "value"],
        message: "Fixture rating refusal",
      },
    ],
  });
  const original = input({ weightValue: "", materials: [" Nylon "] });
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(original),
  );
  assert.equal(result.result.ok, false);
  assert.equal(result.result.errors.waterproofRating, "Fixture rating refusal");
  assert.equal(result.result.errors.weightValue, undefined);
  assert.deepEqual(result.result.input, original);
  assert.equal(fixture.writes().length, 1);
  assert.notEqual(fixture.current().weight, null);
});

test("a delete refusal reports a partial save and shows the current persisted values", async () => {
  const fixture = fakeSpecAdmin({
    deleteErrors: [
      { field: ["metafields", "0"], message: "Fixture clearing refusal" },
    ],
  });
  const original = input({ weightValue: "600", waterproofRating: "" });
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(original),
  );
  assert.equal(result.result.ok, false);
  assert.equal(result.result.partial, true);
  assert.ok(result.result.errors.waterproofRating);
  assert.match(result.result.errors.form, /Some changes were saved/);
  assert.equal(result.result.current.weight, "600 g");
  assert.equal(result.result.current.waterproofRating, "Rainproof");
  assert.deepEqual(result.result.input, original);
});

test("lost mutation responses remain uncertain rather than claiming a successful save", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = fakeSpecAdmin({ setTransportFailure: true });
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(input({ weightValue: "600" })),
  );
  assert.equal(result.result.ok, false);
  assert.equal(result.status, 502);
  assert.match(result.result.errors.form, /could not be confirmed/);
  assert.equal(result.result.current.weight, "600 g");
});

test("readback failures and concurrent changes do not produce success results", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const options of [
    { readbackFailure: true },
    { concurrentChange: product() },
  ]) {
    const fixture = fakeSpecAdmin(options);
    const result = await saveProductSpecifications(
      fixture.admin,
      id,
      specFormEntries(input({ weightValue: "600" })),
    );
    assert.equal(result.result.ok, false);
    assert.ok(result.result.errors.form);
  }
});

test("missing definitions and unknown products stop before writes", async () => {
  const missingSettings = fakeSpecAdmin({
    definitions: { weight: null, rating: null, materials: null },
  });
  assert.equal(
    (
      await saveProductSpecifications(
        missingSettings.admin,
        id,
        specFormEntries(input()),
      )
    ).status,
    409,
  );
  assert.equal(missingSettings.writes().length, 0);
  const missingProduct = fakeSpecAdmin({ product: null });
  assert.equal(
    (
      await saveProductSpecifications(
        missingProduct.admin,
        id,
        specFormEntries(input()),
      )
    ).status,
    404,
  );
  assert.equal(missingProduct.writes().length, 0);
});

test("definition transport errors preserve raw input without a write", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = fakeSpecAdmin({ definitionError: true });
  const original = input({ weightValue: " 600 " });
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(original),
  );
  assert.equal(result.result.ok, false);
  assert.deepEqual(result.result.input, original);
  assert.equal(fixture.writes().length, 0);
});

test("a response for a different product is refused before any write", async (t) => {
  t.mock.method(console, "error", () => {});
  const fixture = fakeSpecAdmin({
    product: { ...product(), id: "gid://shopify/Product/99" },
  });
  const result = await saveProductSpecifications(
    fixture.admin,
    id,
    specFormEntries(input()),
  );
  assert.equal(result.result.ok, false);
  assert.equal(fixture.writes().length, 0);
});

test("editor preparation only adds the test command and can be repeated", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spec-editor-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pkg = {
    name: "my-registered-app",
    author: "Fixture",
    dependencies: { "@shopify/shopify-app-react-router": "^3.0.1" },
    devDependencies: { "@shopify/polaris-types": "1.0.1" },
    scripts: { build: "react-router build" },
  };
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(pkg));
  editorSetup.prepareEditor(root);
  editorSetup.prepareEditor(root);
  const result = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  );
  assert.equal(result.name, pkg.name);
  assert.equal(result.author, pkg.author);
  assert.deepEqual(result.dependencies, pkg.dependencies);
  assert.deepEqual(result.devDependencies, pkg.devDependencies);
  assert.equal(result.scripts.build, pkg.scripts.build);
  assert.ok(result.scripts.test);
});
