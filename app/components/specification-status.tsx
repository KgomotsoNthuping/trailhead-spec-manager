import type { ProductSummary } from "../lib/product-specs.ts";

export function SpecificationStatus({ product }: { product: ProductSummary }) {
  return (
    <s-stack direction="block" gap="small">
      <s-badge tone={product.complete ? "success" : "warning"}>
        {product.complete ? "Complete" : "Missing specs"}
      </s-badge>
      {!product.complete && (
        <s-text color="subdued">
          Missing: {product.missingSpecs.join(", ")}
        </s-text>
      )}
    </s-stack>
  );
}
