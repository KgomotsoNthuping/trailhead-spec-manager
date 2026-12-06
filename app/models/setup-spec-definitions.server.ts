import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import starters from "../data/specification-definitions.json" with { type: "json" };
import type { SpecDefinitions } from "../lib/spec-rules.ts";
import {
  logDefinitionCost,
  readSpecDefinitions,
} from "./spec-definitions.server.ts";
import { ProductDataError } from "./product-specs.server.ts";

export const CREATE_SPEC_DEFINITION_MUTATION = `
  mutation CreateProductSpecificationDefinition($definition: MetafieldDefinitionInput!) {
    metafieldDefinitionCreate(definition: $definition) {
      createdDefinition { id }
      userErrors { field message code }
    }
  }
`;

type SetupError = {
  field: string[] | null;
  message: string;
  code: string | null;
};
export type SpecSetupResult = {
  ready: boolean;
  issues: string[];
  created: string[];
};

async function createDefinition(
  admin: AdminApiContext,
  definition: (typeof starters)[number]["definition"],
) {
  const response = await admin.graphql(CREATE_SPEC_DEFINITION_MUTATION, {
    variables: { definition: structuredClone(definition) },
  });
  const body = (await response.json()) as {
    data?: {
      metafieldDefinitionCreate?: {
        createdDefinition: { id: string } | null;
        userErrors: SetupError[];
      };
    };
    errors?: { message: string }[];
    extensions?: unknown;
  };
  logDefinitionCost("Specification definition creation", body?.extensions);
  const payload = body?.data?.metafieldDefinitionCreate;
  if (
    body?.errors?.length ||
    !payload ||
    !Array.isArray(payload.userErrors) ||
    payload.userErrors.some(
      (error) =>
        !error ||
        typeof error.message !== "string" ||
        (error.code !== null && typeof error.code !== "string"),
    )
  ) {
    console.error(
      "Specification definition creation was refused:",
      body?.errors?.map((error) => error.message).join("; ") ??
        "Incomplete response",
    );
    throw new ProductDataError(
      "Setup could not be confirmed. Check the app's product permission, then retry setup.",
    );
  }
  if (
    !payload.userErrors.length &&
    (!payload.createdDefinition ||
      typeof payload.createdDefinition.id !== "string" ||
      !payload.createdDefinition.id)
  ) {
    throw new ProductDataError(
      "Shopify did not confirm the new product setting. Retry setup to check its current state.",
    );
  }
  return payload;
}

export async function ensureSpecDefinitions(
  admin: AdminApiContext,
): Promise<SpecSetupResult> {
  let settings: Awaited<ReturnType<typeof readSpecDefinitions>>;
  try {
    settings = await readSpecDefinitions(admin);
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ready: false,
      created: [],
      issues: [
        error instanceof ProductDataError
          ? error.message
          : "Product specification settings could not be checked. Refresh the page and try again.",
      ],
    };
  }
  const issues: string[] = [];
  const created: string[] = [];
  let attemptedCreation = false;
  for (const starter of starters) {
    const field = starter.field as keyof SpecDefinitions;
    if (settings.definitions[field] !== null) continue;
    attemptedCreation = true;
    try {
      const result = await createDefinition(admin, starter.definition);
      if (!result.userErrors.length) {
        created.push(starter.label);
        continue;
      }
      if (result.userErrors.every((error) => error.code === "TAKEN")) {
        settings = await readSpecDefinitions(admin);
        if (settings.definitions[field]) continue;
        issues.push(
          `${starter.label} was reported as already configured, but could not be found. Retry setup or ask the store administrator to review it.`,
        );
      } else {
        issues.push(
          `${starter.label} could not be configured. ${result.userErrors.map((error) => error.message).join(" ")} Review the store's product settings and app permission, then retry.`,
        );
      }
    } catch (error) {
      if (error instanceof Response) throw error;
      console.error(
        `Specification setup failed for ${starter.definition.key}:`,
        error instanceof Error ? error.message : "Unknown error",
      );
      issues.push(
        `${starter.label} could not be configured. ${error instanceof ProductDataError ? error.message : "Check the app's product permission and connection, then retry setup."}`,
      );
    }
  }
  if (attemptedCreation) {
    try {
      settings = await readSpecDefinitions(admin);
    } catch (error) {
      if (error instanceof Response) throw error;
      return {
        ready: false,
        created,
        issues: [
          ...new Set([
            ...issues,
            "Setup changes could not be checked. Retry setup before editing product specifications.",
          ]),
        ],
      };
    }
  }
  const combined = [...new Set([...issues, ...settings.issues])];
  return {
    ready: settings.rules !== null && combined.length === 0,
    created,
    issues: combined,
  };
}
