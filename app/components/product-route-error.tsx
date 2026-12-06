import { isRouteErrorResponse, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";

export function ProductRouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && [400, 404, 502].includes(error.status)) {
    const message =
      error.data && typeof error.data === "object" && "message" in error.data
        ? String(error.data.message)
        : "The product page could not be opened.";
    return (
      <s-page heading="Product specifications">
        <s-banner heading="Unable to open this page" tone="critical">
          <s-paragraph>{message}</s-paragraph>
          <s-link href="/app">Return to products</s-link>
        </s-banner>
      </s-page>
    );
  }
  return boundary.error(error);
}
