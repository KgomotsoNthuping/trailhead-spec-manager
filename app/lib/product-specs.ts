export type MetafieldValue = { type: string; value: string } | null;

export type ProductSpecRecord = {
  id: string;
  title: string;
  weight: MetafieldValue;
  waterproofRating: MetafieldValue;
  materials: MetafieldValue;
};

export type ProductSummary = {
  id: string;
  title: string;
  weight: string | null;
  waterproofRating: string | null;
  materials: string[];
  missingSpecs: string[];
  complete: boolean;
};

export function isProductSpecRecord(
  value: unknown,
): value is ProductSpecRecord {
  if (
    !value ||
    typeof value !== "object" ||
    !("id" in value) ||
    !("title" in value) ||
    typeof value.id !== "string" ||
    !/^gid:\/\/shopify\/Product\/[1-9]\d{0,19}$/.test(value.id) ||
    typeof value.title !== "string"
  )
    return false;
  return ["weight", "waterproofRating", "materials"].every((key) => {
    if (!(key in value)) return false;
    const field = (value as Record<string, unknown>)[key];
    return (
      field === null ||
      Boolean(
        field &&
        typeof field === "object" &&
        "type" in field &&
        "value" in field &&
        typeof field.type === "string" &&
        typeof field.value === "string",
      )
    );
  });
}

const weightLabels: Record<string, string> = {
  grams: "g",
  kilograms: "kg",
  ounces: "oz",
  pounds: "lb",
};

export function readJsonValue(field: MetafieldValue): unknown {
  if (!field) return null;
  try {
    return JSON.parse(field.value);
  } catch {
    return null;
  }
}

export function readWeight(field: MetafieldValue): string | null {
  if (field?.type !== "weight") return null;
  const value = readJsonValue(field);
  if (
    !value ||
    typeof value !== "object" ||
    !("value" in value) ||
    !("unit" in value)
  )
    return null;
  if (
    typeof value.value !== "number" ||
    !Number.isFinite(value.value) ||
    typeof value.unit !== "string" ||
    !Object.hasOwn(weightLabels, value.unit)
  )
    return null;
  const amount = new Intl.NumberFormat("en", {
    maximumSignificantDigits: 12,
  }).format(value.value);
  return `${amount} ${weightLabels[value.unit]}`;
}

export function summarizeProduct(product: ProductSpecRecord): ProductSummary {
  const weight = readWeight(product.weight);
  const waterproofRating =
    product.waterproofRating?.type === "single_line_text_field"
      ? product.waterproofRating.value.trim() || null
      : null;
  const materialValues =
    product.materials?.type === "list.single_line_text_field"
      ? readJsonValue(product.materials)
      : null;
  const materials = Array.isArray(materialValues)
    ? materialValues
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
  const missingSpecs = [
    ...(!weight ? ["Weight"] : []),
    ...(!waterproofRating ? ["Waterproof rating"] : []),
    ...(materials.length === 0 ? ["Materials"] : []),
  ];
  return {
    id: product.id,
    title: product.title,
    weight,
    waterproofRating,
    materials,
    missingSpecs,
    complete: missingSpecs.length === 0,
  };
}
