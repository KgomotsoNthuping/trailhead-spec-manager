import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseConfiguration, parseConfigurationText } from "./configuration.js";

const fixture = () =>
  JSON.parse(
    readFileSync(
      new URL("../fixtures/configuration.valid.json", import.meta.url),
      "utf8",
    ),
  );

test("valid merchant configuration is normalized without changing its input", () => {
  const value = fixture();
  value.mainGearTypes[0] = " Jacket ";
  const original = structuredClone(value);
  const settings = parseConfiguration(value);
  assert.equal(settings.mainGearTypes[0], "Jacket");
  assert.deepEqual(value, original);
  settings.tiers[0].percentage = 99;
  settings.shipping.maximumWeightKg = 99;
  settings.mainGearTypes.push("Other");
  assert.deepEqual(value, original);
});

test("a valid JSON text adapter delegates to the same object validator", () => {
  const value = fixture();
  assert.deepEqual(
    parseConfigurationText(JSON.stringify(value)),
    parseConfiguration(value),
  );
});

for (const [label, value] of [
  ["missing configuration", undefined],
  ["null configuration", null],
  ["array configuration", []],
  ["text passed as parsed jsonValue", JSON.stringify(fixture())],
  ["numeric configuration", 150],
  ["boolean configuration", false],
]) {
  test(`${label} returns no settings`, () =>
    assert.equal(parseConfiguration(value), null));
}

for (const [label, change] of [
  [
    "percentage of 150",
    (value) => {
      value.tiers[1].percentage = 150;
    },
  ],
  [
    "negative percentage",
    (value) => {
      value.tiers[0].percentage = -1;
    },
  ],
  [
    "percentage supplied as text",
    (value) => {
      value.tiers[0].percentage = "5";
    },
  ],
  [
    "nonfinite percentage",
    (value) => {
      value.tiers[0].percentage = NaN;
    },
  ],
  [
    "negative weight limit",
    (value) => {
      value.shipping.maximumWeightKg = -10;
    },
  ],
  [
    "zero weight limit",
    (value) => {
      value.shipping.maximumWeightKg = 0;
    },
  ],
  [
    "weight limit supplied as ten",
    (value) => {
      value.shipping.maximumWeightKg = "ten";
    },
  ],
  [
    "overflowing converted weight limit",
    (value) => {
      value.shipping.maximumWeightKg = Number.MAX_VALUE;
    },
  ],
  [
    "zero subtotal threshold",
    (value) => {
      value.shipping.minimumSubtotal = 0;
    },
  ],
  [
    "negative subtotal threshold",
    (value) => {
      value.shipping.minimumSubtotal = -2500;
    },
  ],
  [
    "text subtotal threshold",
    (value) => {
      value.shipping.minimumSubtotal = "2500";
    },
  ],
  [
    "fractional-cent threshold",
    (value) => {
      value.shipping.minimumSubtotal = 2500.001;
    },
  ],
  [
    "tiny sub-cent threshold",
    (value) => {
      value.shipping.minimumSubtotal = 0.000000000001;
    },
  ],
  [
    "underflow-sized threshold",
    (value) => {
      value.shipping.minimumSubtotal = Number.MIN_VALUE;
    },
  ],
  [
    "unsafe cent value",
    (value) => {
      value.shipping.minimumSubtotal = Number.MAX_SAFE_INTEGER;
    },
  ],
  [
    "empty type list",
    (value) => {
      value.mainGearTypes = [];
    },
  ],
  [
    "non-text type",
    (value) => {
      value.mainGearTypes[0] = 7;
    },
  ],
  [
    "blank type",
    (value) => {
      value.mainGearTypes[0] = " ";
    },
  ],
  [
    "repeated normalized type",
    (value) => {
      value.mainGearTypes[1] = " jacket ";
    },
  ],
  [
    "overlong type",
    (value) => {
      value.mainGearTypes[0] = "x".repeat(81);
    },
  ],
  [
    "control character in a type",
    (value) => {
      value.mainGearTypes[0] = "Trail\nPack";
    },
  ],
  [
    "too many types",
    (value) => {
      value.mainGearTypes = Array.from(
        { length: 33 },
        (_, index) => `Type ${index}`,
      );
    },
  ],
  [
    "empty tiers",
    (value) => {
      value.tiers = [];
    },
  ],
  [
    "out-of-order tiers",
    (value) => {
      value.tiers.reverse();
    },
  ],
  [
    "repeated tier count",
    (value) => {
      value.tiers[1].minimumKinds = value.tiers[0].minimumKinds;
    },
  ],
  [
    "fractional tier count",
    (value) => {
      value.tiers[0].minimumKinds = 1.5;
    },
  ],
  [
    "zero tier count",
    (value) => {
      value.tiers[0].minimumKinds = 0;
    },
  ],
  [
    "unreachable tier",
    (value) => {
      value.tiers[1].minimumKinds = 5;
    },
  ],
  [
    "decreasing reward",
    (value) => {
      value.tiers[1].percentage = 1;
    },
  ],
  [
    "unknown root field",
    (value) => {
      value.unexpected = true;
    },
  ],
  [
    "unknown tier field",
    (value) => {
      value.tiers[0].unexpected = true;
    },
  ],
  [
    "unknown shipping field",
    (value) => {
      value.shipping.unexpected = true;
    },
  ],
  [
    "missing required field",
    (value) => {
      delete value.shipping.currencyCode;
    },
  ],
  [
    "unsupported version",
    (value) => {
      value.version = 2;
    },
  ],
  [
    "lowercase currency",
    (value) => {
      value.shipping.currencyCode = "zar";
    },
  ],
]) {
  test(`configuration refuses ${label}`, () => {
    const value = fixture();
    change(value);
    assert.equal(parseConfiguration(value), null);
  });
}

test("not JSON and JSON with the wrong shape never throw", () => {
  for (const value of [
    undefined,
    null,
    10,
    "not JSON",
    "{",
    "null",
    "[]",
    '"ten"',
    '{"__proto__":{}}',
  ]) {
    assert.doesNotThrow(() =>
      assert.equal(parseConfigurationText(value), null),
    );
  }
});

test("percentage boundaries, fractional parcel limits and exact cents are supported", () => {
  const value = fixture();
  value.tiers[0].percentage = 0;
  value.tiers[1].percentage = 100;
  value.shipping.minimumSubtotal = 2500.01;
  value.shipping.maximumWeightKg = 0.25;
  assert.ok(parseConfiguration(value));
});

test("a changed merchant percentage is accepted without a default configuration", () => {
  const value = fixture();
  value.tiers[1].percentage = 15;
  assert.equal(parseConfiguration(value).tiers[1].percentage, 15);
  assert.equal(parseConfiguration({}), null);
});

test("accessors, symbols, custom prototypes and hostile objects are rejected safely", () => {
  const accessor = fixture();
  Object.defineProperty(accessor, "version", {
    get() {
      throw new Error("Do not invoke");
    },
    enumerable: true,
  });
  const symbolic = fixture();
  symbolic[Symbol("unexpected")] = true;
  const inherited = Object.assign(Object.create({ extra: true }), fixture());
  const hostile = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("Unreadable");
      },
    },
  );
  for (const value of [accessor, symbolic, inherited, hostile])
    assert.doesNotThrow(() => assert.equal(parseConfiguration(value), null));
});
