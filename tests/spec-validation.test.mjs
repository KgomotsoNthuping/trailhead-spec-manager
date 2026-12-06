import assert from "node:assert/strict";
import test from "node:test";
import { decodeSpecRules } from "../app/lib/spec-rules.ts";
import {
  specFormEntries,
  validateSpecForm,
} from "../app/lib/spec-validation.ts";
import { specInputFromProduct } from "../app/lib/spec-input.ts";
import { definitions, input, product } from "./spec-fixtures.mjs";

const rules = () => decodeSpecRules(definitions()).rules;
const validate = (overrides) =>
  validateSpecForm(specFormEntries(input(overrides)), rules());

test("valid form text becomes typed values and clean materials", () => {
  const result = validate({
    weightValue: " 0.42 ",
    weightUnit: "kilograms",
    materials: [" Nylon ", "", "nylon", "Mesh"],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.values, {
    weight: { value: 0.42, unit: "kilograms" },
    waterproofRating: "Rainproof",
    materials: ["Nylon", "Mesh"],
  });
});

test("all four weight units and the inclusive minimum and maximum are accepted", () => {
  for (const [weightValue, weightUnit] of [
    ["1", "grams"],
    ["25000", "grams"],
    ["0.001", "kilograms"],
    ["25", "kilograms"],
    ["1", "ounces"],
    ["1", "pounds"],
  ]) {
    assert.equal(
      validate({ weightValue, weightUnit }).ok,
      true,
      `${weightValue} ${weightUnit}`,
    );
  }
});

for (const value of [
  "-60",
  "0",
  "-0",
  "NaN",
  "Infinity",
  "0x10",
  "1e3",
  "1,2",
  "0.5",
  "25001",
]) {
  test(`refuses invalid weight ${value} g`, () => {
    const result = validate({ weightValue: value });
    assert.equal(result.ok, false);
    assert.ok(result.errors.weightValue);
    assert.equal(result.input.weightValue, value);
  });
}

test("an unknown unit is refused even for an empty weight", () => {
  assert.ok(validate({ weightUnit: "stones" }).errors.weightUnit);
  assert.ok(
    validate({ weightValue: "", weightUnit: "stones" }).errors.weightUnit,
  );
});

test("blank fields become deletion intentions", () => {
  const result = validate({
    weightValue: " ",
    waterproofRating: "  ",
    materials: ["", " "],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.values, {
    weight: null,
    waterproofRating: null,
    materials: null,
  });
});

test("ratings follow the supplied live choices without a hardcoded rating list", () => {
  assert.equal(validate({ waterproofRating: "Invented rating" }).ok, false);
  const changed = rules();
  changed.ratingChoices = ["Stormproof"];
  assert.equal(
    validateSpecForm(
      specFormEntries(input({ waterproofRating: "Stormproof" })),
      changed,
    ).ok,
    true,
  );
  assert.ok(
    validateSpecForm(specFormEntries(input()), changed).errors.waterproofRating,
  );
});

test("material item limits, list limits and single-line constraints are enforced", () => {
  assert.ok(
    validate({
      materials: Array.from({ length: 13 }, (_, index) => `Material ${index}`),
    }).errors.materials,
  );
  assert.ok(validate({ materials: ["a".repeat(81)] }).errors.materialItems[0]);
  assert.ok(validate({ materials: ["Nylon\nMesh"] }).errors.materialItems[0]);
  assert.equal(validate({ materials: ["😀".repeat(80)] }).ok, true);
  assert.ok(
    validate({ materials: Array.from({ length: 51 }, () => "") }).errors
      .materials,
  );
  const strict = rules();
  strict.materials.minItems = 2;
  strict.materials.maxItems = 3;
  assert.ok(
    validateSpecForm(specFormEntries(input()), strict).errors.materials,
  );
  assert.equal(
    validateSpecForm(specFormEntries(input({ materials: [] })), strict).ok,
    true,
  );
});

test("unknown, duplicated, missing and non-text fields are refused", () => {
  const entries = specFormEntries(input());
  assert.ok(
    validateSpecForm(
      [...entries, ["ownerId", "gid://shopify/Product/99"]],
      rules(),
    ).errors.form,
  );
  assert.ok(
    validateSpecForm([...entries, ["weightValue", "500"]], rules()).errors
      .weightValue,
  );
  assert.ok(
    validateSpecForm(
      entries.filter(([name]) => name !== "weightUnit"),
      rules(),
    ).errors.weightUnit,
  );
  assert.ok(
    validateSpecForm(
      entries.map(([name, value]) => [
        name,
        name === "weightValue" ? new Blob(["5"]) : value,
      ]),
      rules(),
    ).errors.form,
  );
  assert.ok(
    validateSpecForm([...entries, ["materials", new Blob(["Nylon"])]], rules())
      .errors.materials,
  );
});

test("missing definition rules stop saving while preserving submitted text", () => {
  const original = input({ weightValue: " 420 ", materials: [" Nylon "] });
  const result = validateSpecForm(specFormEntries(original), null);
  assert.equal(result.ok, false);
  assert.ok(result.errors.form);
  assert.deepEqual(result.input, original);
});

test("definition parsing reads live choices, weight units and stricter material limits", () => {
  const settings = definitions();
  settings.rating.validations[0].value = '["Stormproof"]';
  settings.materials.validations.push({ name: "max", value: "30" });
  const result = decodeSpecRules(settings);
  assert.deepEqual(result.rules.weight, { minGrams: 1, maxGrams: 25000 });
  assert.deepEqual(result.rules.ratingChoices, ["Stormproof"]);
  assert.equal(result.rules.materials.maxLength, 30);
});

test("missing, incompatible, unreadable and private definitions block the editor", () => {
  for (const change of [
    (settings) => {
      settings.weight = null;
    },
    (settings) => {
      settings.rating.type.name = "number_integer";
    },
    (settings) => {
      settings.materials.access.storefront = "NONE";
    },
    (settings) => {
      settings.weight.validations[0].value = "broken";
    },
    (settings) => {
      settings.rating.validations[0].value = "[]";
    },
    (settings) => {
      settings.materials.validations[1].value = "0";
    },
  ]) {
    const settings = definitions();
    change(settings);
    const result = decodeSpecRules(settings);
    assert.equal(result.rules, null);
    assert.ok(result.issues.length);
  }
});

test("initial editor values preserve unknown legacy text instead of silently clearing it", () => {
  const raw = product();
  assert.deepEqual(specInputFromProduct(raw), input());
  raw.weight = { type: "weight", value: '{"value":5,"unit":"stones"}' };
  assert.equal(specInputFromProduct(raw).weightUnit, "stones");
  raw.materials = { type: "single_line_text_field", value: "Legacy material" };
  assert.deepEqual(specInputFromProduct(raw).materials, ["Legacy material"]);
});
