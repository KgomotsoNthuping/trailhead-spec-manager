import { useEffect, useRef, useState } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import {
  data,
  useLoaderData,
  useLocation,
  useNavigate,
  useNavigation,
  useRevalidator,
} from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  listProductSpecs,
  ProductDataError,
} from "../models/product-specs.server.ts";
import {
  pageUrl,
  pickProductUrl,
  productUrl,
  readPagination,
} from "../lib/product-navigation.ts";
import { SpecificationStatus } from "../components/specification-status.tsx";
import { ProductRouteError } from "../components/product-route-error.tsx";
import { ensureSpecDefinitions } from "../models/setup-spec-definitions.server.ts";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);
  let pagination: ReturnType<typeof readPagination>;
  try {
    pagination = readPagination(url.searchParams);
  } catch (error) {
    throw data(
      {
        message:
          error instanceof Error ? error.message : "Invalid product page.",
      },
      { status: 400 },
    );
  }
  const setup = await ensureSpecDefinitions(admin);
  try {
    const result = await listProductSpecs(admin, pagination);
    const { pageInfo } = result;
    return {
      ...result,
      setup,
      products: result.products.map((product) => ({
        ...product,
        href: productUrl(product.id, url.search),
      })),
      nextUrl:
        pageInfo.hasNextPage && pageInfo.endCursor
          ? pageUrl(url.search, "after", pageInfo.endCursor)
          : null,
      previousUrl:
        pageInfo.hasPreviousPage && pageInfo.startCursor
          ? pageUrl(url.search, "before", pageInfo.startCursor)
          : null,
    };
  } catch (error) {
    if (error instanceof ProductDataError)
      throw data({ message: error.message }, { status: 502 });
    throw error;
  }
};

export default function Products() {
  const { products, nextUrl, previousUrl, setup } =
    useLoaderData<typeof loader>();
  const shopify = useAppBridge();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const location = useLocation();
  const table = useRef<HTMLElementTagNameMap["s-table"]>(null);
  const pageLock = useRef(false);
  const pickerLock = useRef(false);
  const [picking, setPicking] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const busy = navigation.state !== "idle" || revalidator.state !== "idle";

  useEffect(() => {
    pageLock.current = false;
  }, [location.key]);

  useEffect(() => {
    const element = table.current;
    if (!element) return;
    const changePage = (url: string | null) => {
      if (!url || busy || pageLock.current || pickerLock.current) return;
      pageLock.current = true;
      void navigate(url);
    };
    const next = () => changePage(nextUrl);
    const previous = () => changePage(previousUrl);
    element.addEventListener("nextpage", next);
    element.addEventListener("previouspage", previous);
    return () => {
      element.removeEventListener("nextpage", next);
      element.removeEventListener("previouspage", previous);
    };
  }, [busy, navigate, nextUrl, previousUrl]);

  const chooseProduct = async () => {
    if (pickerLock.current || busy || pageLock.current) return;
    pickerLock.current = true;
    setPicking(true);
    setPickerError(null);
    try {
      const url = await pickProductUrl(
        () =>
          shopify.resourcePicker({
            type: "product",
            multiple: false,
            filter: { variants: false },
          }),
        location.search,
      );
      if (url) await navigate(url);
    } catch {
      setPickerError(
        "The product picker could not open. Try again from Shopify Admin.",
      );
    } finally {
      pickerLock.current = false;
      setPicking(false);
    }
  };

  return (
    <s-page heading="Product specifications" inlineSize="large">
      <s-button
        slot="primary-action"
        onClick={chooseProduct}
        loading={picking || undefined}
        disabled={busy || undefined}
      >
        Edit a product
      </s-button>
      {!setup.ready && (
        <s-banner
          heading="Product specification setup needs attention"
          tone="critical"
        >
          <s-unordered-list>
            {setup.issues.map((issue) => (
              <s-list-item key={issue}>{issue}</s-list-item>
            ))}
          </s-unordered-list>
          <s-button
            onClick={() => {
              void revalidator.revalidate();
            }}
            loading={revalidator.state !== "idle" || undefined}
            disabled={busy || undefined}
          >
            Retry setup
          </s-button>
        </s-banner>
      )}
      {pickerError && (
        <s-banner heading="Product picker unavailable" tone="critical">
          {pickerError}
        </s-banner>
      )}
      <s-section>
        <s-paragraph>
          Review weight, waterproof rating and materials. Missing specs means at
          least one of these fields is empty.
        </s-paragraph>
      </s-section>
      <s-section heading="Products" padding="none">
        <s-table
          ref={table}
          paginate
          loading={busy || undefined}
          hasNextPage={Boolean(nextUrl) || undefined}
          hasPreviousPage={Boolean(previousUrl) || undefined}
        >
          <s-table-header-row>
            <s-table-header listSlot="primary">Product</s-table-header>
            <s-table-header>Weight</s-table-header>
            <s-table-header>Waterproof rating</s-table-header>
            <s-table-header>Materials</s-table-header>
            <s-table-header listSlot="secondary">Specifications</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {products.map((product) => (
              <s-table-row key={product.id}>
                <s-table-cell>
                  {product.href ? (
                    <s-link href={product.href}>{product.title}</s-link>
                  ) : (
                    product.title
                  )}
                </s-table-cell>
                <s-table-cell>{product.weight ?? "Not set"}</s-table-cell>
                <s-table-cell>
                  {product.waterproofRating ?? "Not set"}
                </s-table-cell>
                <s-table-cell>
                  {product.materials.length
                    ? product.materials.join(", ")
                    : "Not set"}
                </s-table-cell>
                <s-table-cell>
                  <SpecificationStatus product={product} />
                </s-table-cell>
              </s-table-row>
            ))}
          </s-table-body>
        </s-table>
      </s-section>
      {products.length === 0 && (
        <s-section heading="No products on this page">
          <s-paragraph>
            Import or add products in Shopify Admin, or return to the first
            page.
          </s-paragraph>
          <s-link href="/app">First product page</s-link>
        </s-section>
      )}
      <s-section>
        <s-paragraph>
          {products.length} products on this page. Products are ordered by
          title.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

export const ErrorBoundary = ProductRouteError;
export const headers: HeadersFunction = (args) => boundary.headers(args);
