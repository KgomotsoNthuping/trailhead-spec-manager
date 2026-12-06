export const WEIGHT_UNITS = [
  { value: "grams", label: "g", grams: 1 },
  { value: "kilograms", label: "kg", grams: 1000 },
  { value: "ounces", label: "oz", grams: 28.349523125 },
  { value: "pounds", label: "lb", grams: 453.59237 },
] as const;

export type WeightUnit = (typeof WEIGHT_UNITS)[number]["value"];

export type SpecRules = {
  weight: { minGrams: number; maxGrams: number };
  ratingChoices: string[];
  materials: {
    minItems: number;
    maxItems: number;
    minLength: number;
    maxLength: number;
  };
};

export type SpecDefinition = {
  id: string;
  namespace: string;
  key: string;
  type: { name: string };
  validations: { name: string; value: string }[];
  access: { storefront: string };
};

export type SpecDefinitions = {
  weight: SpecDefinition | null;
  rating: SpecDefinition | null;
  materials: SpecDefinition | null;
};

function validation(definition: SpecDefinition, name: string) {
  return definition.validations.find((item) => item.name === name)?.value;
}

function weightBound(definition: SpecDefinition, name: string) {
  const raw = validation(definition, name);
  if (!raw) throw new Error(`Weight needs a valid ${name}imum setting.`);
  const parsed: unknown = JSON.parse(raw);
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("value" in parsed) ||
    !("unit" in parsed) ||
    typeof parsed.value !== "number" ||
    !Number.isFinite(parsed.value) ||
    typeof parsed.unit !== "string"
  ) {
    throw new Error("Weight limits could not be read.");
  }
  const unit = WEIGHT_UNITS.find(
    (item) => item.value === parsed.unit || item.label === parsed.unit,
  );
  if (!unit) throw new Error("Weight uses an unsupported unit in its limits.");
  return parsed.value * unit.grams;
}

function integerRule(
  definition: SpecDefinition,
  name: string,
  fallback: number,
) {
  const raw = validation(definition, name);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    throw new Error("Materials has an unreadable limit.");
  return Number(raw);
}

export function decodeSpecRules(definitions: SpecDefinitions): {
  rules: SpecRules | null;
  issues: string[];
} {
  const issues: string[] = [];
  for (const [field, key, type, label] of [
    ["weight", "weight", "weight", "Weight"],
    [
      "rating",
      "waterproof_rating",
      "single_line_text_field",
      "Waterproof rating",
    ],
    ["materials", "materials", "list.single_line_text_field", "Materials"],
  ] as const) {
    const definition = definitions[field];
    if (!definition) issues.push(`${label} is not configured for this store.`);
    else if (
      definition.namespace !== "custom" ||
      definition.key !== key ||
      definition.type.name !== type
    ) {
      issues.push(`${label} has an incompatible product setting.`);
    } else if (definition.access.storefront !== "PUBLIC_READ") {
      issues.push(`${label} needs storefront access enabled.`);
    }
  }
  if (
    issues.length ||
    !definitions.weight ||
    !definitions.rating ||
    !definitions.materials
  )
    return { rules: null, issues };
  try {
    const minGrams = weightBound(definitions.weight, "min");
    const maxGrams = weightBound(definitions.weight, "max");
    if (
      minGrams < 0 ||
      maxGrams <= 0 ||
      minGrams > maxGrams ||
      !Number.isFinite(maxGrams)
    )
      throw new Error("Weight has incompatible limits.");
    const choices: unknown = JSON.parse(
      validation(definitions.rating, "choices") ?? "null",
    );
    if (
      !Array.isArray(choices) ||
      choices.length === 0 ||
      choices.some((item) => typeof item !== "string" || !item.trim())
    ) {
      throw new Error("Waterproof rating needs a readable choice list.");
    }
    const materials = {
      minItems: Math.max(1, integerRule(definitions.materials, "list.min", 1)),
      maxItems: Math.min(
        12,
        integerRule(definitions.materials, "list.max", 12),
      ),
      minLength: integerRule(definitions.materials, "min", 0),
      maxLength: Math.min(80, integerRule(definitions.materials, "max", 80)),
    };
    if (
      materials.minItems > materials.maxItems ||
      materials.minLength > materials.maxLength ||
      materials.maxLength === 0
    ) {
      throw new Error("Materials has limits this editor cannot support.");
    }
    return {
      rules: {
        weight: { minGrams, maxGrams },
        ratingChoices: [...new Set(choices as string[])],
        materials,
      },
      issues: [],
    };
  } catch (error) {
    return {
      rules: null,
      issues: [
        error instanceof Error
          ? error.message
          : "Product specification settings could not be read.",
      ],
    };
  }
}
