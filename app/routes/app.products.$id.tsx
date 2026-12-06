import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { data, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  getProductSpecRecord,
  ProductDataError,
} from "../models/product-specs.server.ts";
import { readSpecDefinitions } from "../models/spec-definitions.server.ts";
import { saveProductSpecifications } from "../models/save-specs.server.ts";
import type { SpecSaveResult } from "../models/save-specs.server.ts";
import { specInputFromProduct } from "../lib/spec-input.ts";
import { summarizeProduct } from "../lib/product-specs.ts";
import { dashboardUrl, productGid } from "../lib/product-navigation.ts";
import { SpecificationStatus } from "../components/specification-status.tsx";
import { ProductRouteError } from "../components/product-route-error.tsx";
import { SpecEditor } from "../components/spec-editor.tsx";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const id = productGid(params.id);
  if (!id)
    throw data({ message: "The product address is invalid." }, { status: 400 });
  try {
    const [existing, settings] = await Promise.all([
      getProductSpecRecord(admin, id),
      readSpecDefinitions(admin),
    ]);
    if (!existing.product)
      throw data(
        { message: "This product was not found in your store." },
        { status: 404 },
      );
    return {
      product: summarizeProduct(existing.product),
      initial: specInputFromProduct(existing.product),
      rules: settings.rules,
      issues: settings.issues,
      backUrl: dashboardUrl(new URL(request.url).search),
    };
  } catch (error) {
    if (error instanceof ProductDataError)
      throw data({ message: error.message }, { status: 502 });
    throw error;
  }
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const id = productGid(params.id);
  if (!id)
    throw data({ message: "The product address is invalid." }, { status: 400 });
  const failure = (message: string, status: number) =>
    data(
      {
        ok: false,
        input: null,
        errors: { form: message },
        rules: null,
        current: null,
        partial: false,
      } satisfies SpecSaveResult,
      { status },
    );
  if (request.method !== "POST")
    return failure("Use the specification form to save this product.", 405);
  let entries: [string, FormDataEntryValue][];
  try {
    entries = Array.from((await request.formData()).entries());
  } catch {
    return failure(
      "The form could not be read. Your input is kept. Try again.",
      400,
    );
  }
  const saved = await saveProductSpecifications(admin, id, entries);
  return data(saved.result, { status: saved.status });
};

export default function ProductSpecifications() {
  const { product, initial, rules, issues, backUrl } =
    useLoaderData<typeof loader>();
  return (
    <s-page heading={product.title}>
      <s-link slot="breadcrumb-actions" href={backUrl}>
        Products
      </s-link>
      <s-section heading="Specification status">
        <SpecificationStatus product={product} />
      </s-section>
      <SpecEditor
        key={product.id}
        initial={initial}
        initialRules={rules}
        issues={issues}
      />
    </s-page>
  );
}

export const ErrorBoundary = ProductRouteError;
export const headers: HeadersFunction = (args) => boundary.headers(args);
