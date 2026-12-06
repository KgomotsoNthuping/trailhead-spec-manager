import { readJsonValue } from "./product-specs.ts";
import type { ProductSpecRecord } from "./product-specs.ts";
import type { SpecInput } from "./spec-validation.ts";

export function specInputFromProduct(product: ProductSpecRecord): SpecInput {
  const weight =
    product.weight?.type === "weight" ? readJsonValue(product.weight) : null;
  let weightValue = product.weight?.value ?? "";
  let weightUnit = "grams";
  if (
    weight &&
    typeof weight === "object" &&
    "value" in weight &&
    "unit" in weight &&
    typeof weight.value === "number" &&
    typeof weight.unit === "string"
  ) {
    weightValue = String(weight.value);
    weightUnit = weight.unit;
  }
  const materials =
    product.materials?.type === "list.single_line_text_field"
      ? readJsonValue(product.materials)
      : null;
  return {
    weightValue,
    weightUnit,
    waterproofRating: product.waterproofRating?.value ?? "",
    materials:
      Array.isArray(materials) &&
      materials.every((item) => typeof item === "string")
        ? materials
        : product.materials
          ? [product.materials.value]
          : [],
  };
}
