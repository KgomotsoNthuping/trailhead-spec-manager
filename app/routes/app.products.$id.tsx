import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { data, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  getProductSpecs,
  ProductDataError,
} from "../models/product-specs.server.ts";
import { dashboardUrl, productGid } from "../lib/product-navigation.ts";
import { SpecificationStatus } from "../components/specification-status.tsx";
import { ProductRouteError } from "../components/product-route-error.tsx";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const id = productGid(params.id);
  if (!id)
    throw data({ message: "The product address is invalid." }, { status: 400 });
  try {
    const result = await getProductSpecs(admin, id);
    if (!result.product)
      throw data(
        { message: "This product was not found in your store." },
        { status: 404 },
      );
    return {
      ...result,
      product: result.product,
      backUrl: dashboardUrl(new URL(request.url).search),
    };
  } catch (error) {
    if (error instanceof ProductDataError)
      throw data({ message: error.message }, { status: 502 });
    throw error;
  }
};

export default function ProductSpecifications() {
  const { product, backUrl } = useLoaderData<typeof loader>();
  return (
    <s-page heading={product.title}>
      <s-link slot="breadcrumb-actions" href={backUrl}>
        Products
      </s-link>
      <s-section heading="Specifications">
        <s-stack direction="block" gap="base">
          <SpecificationStatus product={product} />
          <s-paragraph>
            <s-text type="strong">Weight: </s-text>
            {product.weight ?? "Not set"}
          </s-paragraph>
          <s-paragraph>
            <s-text type="strong">Waterproof rating: </s-text>
            {product.waterproofRating ?? "Not set"}
          </s-paragraph>
          <s-paragraph>
            <s-text type="strong">Materials: </s-text>
            {product.materials.length
              ? product.materials.join(", ")
              : "Not set"}
          </s-paragraph>
          <s-link href={backUrl}>Back to products</s-link>
        </s-stack>
      </s-section>
    </s-page>
  );
}

export const ErrorBoundary = ProductRouteError;
export const headers: HeadersFunction = (args) => boundary.headers(args);
