import { WEIGHT_UNITS } from "./spec-rules.ts";
import type { SpecRules, WeightUnit } from "./spec-rules.ts";

export type SpecInput = {
  weightValue: string;
  weightUnit: string;
  waterproofRating: string;
  materials: string[];
};
export type SpecErrors = {
  form?: string;
  weightValue?: string;
  weightUnit?: string;
  waterproofRating?: string;
  materials?: string;
  materialItems?: Record<number, string>;
};
export type SpecValues = {
  weight: { value: number; unit: WeightUnit } | null;
  waterproofRating: string | null;
  materials: string[] | null;
};
export type SpecValidation =
  | { ok: false; input: SpecInput; errors: SpecErrors }
  | { ok: true; input: SpecInput; errors: SpecErrors; values: SpecValues };

export function validateSpecForm(
  entries: Iterable<readonly [string, unknown]>,
  rules: SpecRules | null,
): SpecValidation {
  const input: SpecInput = {
    weightValue: "",
    weightUnit: "",
    waterproofRating: "",
    materials: [],
  };
  const errors: SpecErrors = {};
  const scalars = ["weightValue", "weightUnit", "waterproofRating"] as const;
  const counts = new Map<string, number>();
  for (const [key, value] of entries) {
    if (key === "materials") {
      if (typeof value !== "string")
        errors.materials = "Materials must contain text values.";
      else input.materials.push(value);
    } else if (scalars.some((item) => item === key)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (typeof value !== "string")
        errors.form = "The form contains a non-text value.";
      else if (counts.get(key) === 1)
        input[key as (typeof scalars)[number]] = value;
    } else
      errors.form = "The form contains fields this editor does not accept.";
  }
  for (const key of scalars) {
    if (counts.get(key) !== 1) errors[key] = "Send this field exactly once.";
  }
  if (!rules)
    errors.form =
      "Product specification settings need attention before saving.";
  const unit = WEIGHT_UNITS.find((item) => item.value === input.weightUnit);
  if (!unit) errors.weightUnit = "Choose g, kg, oz or lb.";
  let weight: SpecValues["weight"] = null;
  const amount = input.weightValue.trim();
  if (amount) {
    const value = Number(amount);
    if (
      !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(amount) ||
      !Number.isFinite(value) ||
      value <= 0
    ) {
      errors.weightValue = "Enter a positive decimal weight.";
    } else if (unit && rules) {
      const grams = value * unit.grams;
      if (
        !Number.isFinite(grams) ||
        grams < rules.weight.minGrams ||
        grams > rules.weight.maxGrams
      ) {
        errors.weightValue = `Weight must be between ${rules.weight.minGrams} g and ${rules.weight.maxGrams} g.`;
      } else weight = { value, unit: unit.value };
    }
  }
  const waterproofRating = input.waterproofRating.trim()
    ? input.waterproofRating
    : null;
  if (
    waterproofRating !== null &&
    rules &&
    !rules.ratingChoices.includes(waterproofRating)
  ) {
    errors.waterproofRating =
      "Choose one of the store's current waterproof ratings.";
  }
  const materials: string[] = [];
  const seen = new Set<string>();
  if (input.materials.length > 50)
    errors.materials = "Too many material rows were submitted.";
  input.materials.forEach((raw, index) => {
    const material = raw.trim();
    if (!material) return;
    const length = Array.from(material).length;
    if (
      /[\r\n]/.test(material) ||
      (rules &&
        (length < rules.materials.minLength ||
          length > rules.materials.maxLength))
    ) {
      errors.materialItems = {
        ...errors.materialItems,
        [index]: `Use one line, up to ${rules?.materials.maxLength ?? 80} characters, within the store's length limit.`,
      };
    }
    const key = material.toLowerCase();
    if (!seen.has(key)) {
      materials.push(material);
      seen.add(key);
    }
  });
  if (
    materials.length &&
    rules &&
    (materials.length < rules.materials.minItems ||
      materials.length > rules.materials.maxItems)
  ) {
    errors.materials = `Use between ${rules.materials.minItems} and ${rules.materials.maxItems} different materials, or clear the list.`;
  }
  if (Object.keys(errors).length) return { ok: false, input, errors };
  return {
    ok: true,
    input,
    errors,
    values: {
      weight,
      waterproofRating,
      materials: materials.length ? materials : null,
    },
  };
}

export function specFormEntries(input: SpecInput): [string, string][] {
  return [
    ["weightValue", input.weightValue],
    ["weightUnit", input.weightUnit],
    ["waterproofRating", input.waterproofRating],
    ...input.materials.map((value): [string, string] => ["materials", value]),
  ];
}
