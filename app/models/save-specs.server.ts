import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { summarizeProduct } from "../lib/product-specs.ts";
import type {
  ProductSpecRecord,
  ProductSummary,
} from "../lib/product-specs.ts";
import type { SpecRules } from "../lib/spec-rules.ts";
import { specInputFromProduct } from "../lib/spec-input.ts";
import { specFormEntries, validateSpecForm } from "../lib/spec-validation.ts";
import type {
  SpecErrors,
  SpecInput,
  SpecValues,
} from "../lib/spec-validation.ts";
import {
  getProductSpecRecord,
  ProductDataError,
} from "./product-specs.server.ts";
import { readSpecDefinitions } from "./spec-definitions.server.ts";

export const SET_SPECIFICATIONS_MUTATION = `
  mutation SaveProductSpecifications($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields { id namespace key type value }
      userErrors { field message code }
    }
  }
`;

export const DELETE_SPECIFICATIONS_MUTATION = `
  mutation ClearProductSpecifications($metafields: [MetafieldIdentifierInput!]!) {
    metafieldsDelete(metafields: $metafields) {
      deletedMetafields { ownerId namespace key }
      userErrors { field message }
    }
  }
`;

type MutationError = { field: string[] | null; message: string };
type SpecKey = "weight" | "waterproof_rating" | "materials";
type SetSpec = {
  ownerId: string;
  namespace: "custom";
  key: SpecKey;
  type: string;
  value: string;
};
type DeleteSpec = { ownerId: string; namespace: "custom"; key: SpecKey };

export type SpecSaveResult = {
  ok: boolean;
  input: SpecInput | null;
  errors: SpecErrors;
  rules: SpecRules | null;
  current: ProductSummary | null;
  partial: boolean;
};

async function mutate(
  admin: AdminApiContext,
  query: string,
  metafields: SetSpec[] | DeleteSpec[],
  name: "metafieldsSet" | "metafieldsDelete",
) {
  const response = await admin.graphql(query, { variables: { metafields } });
  const body = (await response.json()) as {
    data?: Record<string, { userErrors: MutationError[] }>;
    errors?: { message: string }[];
  };
  if (
    !body?.data?.[name] ||
    body.errors?.length ||
    !Array.isArray(body.data[name].userErrors)
  ) {
    console.error(
      "Specification mutation could not be confirmed:",
      body?.errors?.map((error) => error.message).join("; ") ??
        "Incomplete response",
    );
    throw new ProductDataError(
      "The save could not be confirmed. Review the current saved values before trying again.",
    );
  }
  return body.data[name].userErrors;
}

function mutationErrors(
  errors: MutationError[],
  fields: (SetSpec | DeleteSpec)[],
): SpecErrors {
  const result: SpecErrors = {};
  const fieldNames = {
    weight: "weightValue",
    waterproof_rating: "waterproofRating",
    materials: "materials",
  } as const;
  for (const error of errors) {
    const index = error.field?.find((item) => /^\d+$/.test(item));
    const key = index === undefined ? undefined : fields[Number(index)]?.key;
    const name =
      key && !error.field?.includes("ownerId") ? fieldNames[key] : "form";
    result[name] = result[name]
      ? `${result[name]} ${error.message}`
      : error.message;
  }
  return result;
}

export function buildSpecMutations(
  product: ProductSpecRecord,
  values: SpecValues,
) {
  const set: SetSpec[] = [];
  const remove: DeleteSpec[] = [];
  const fields = [
    {
      key: "weight",
      type: "weight",
      value: values.weight ? JSON.stringify(values.weight) : null,
      exists: product.weight !== null,
    },
    {
      key: "waterproof_rating",
      type: "single_line_text_field",
      value: values.waterproofRating,
      exists: product.waterproofRating !== null,
    },
    {
      key: "materials",
      type: "list.single_line_text_field",
      value: values.materials ? JSON.stringify(values.materials) : null,
      exists: product.materials !== null,
    },
  ] as const;
  for (const field of fields) {
    const owner = {
      ownerId: product.id,
      namespace: "custom" as const,
      key: field.key,
    };
    if (field.value !== null)
      set.push({ ...owner, type: field.type, value: field.value });
    else if (field.exists) remove.push(owner);
  }
  return { set, remove };
}

async function readCurrent(admin: AdminApiContext, id: string) {
  try {
    const result = await getProductSpecRecord(admin, id);
    return result.product ? summarizeProduct(result.product) : null;
  } catch (error) {
    if (error instanceof Response) throw error;
    return null;
  }
}

export async function saveProductSpecifications(
  admin: AdminApiContext,
  id: string,
  entries: readonly (readonly [string, unknown])[],
) {
  const raw = validateSpecForm(entries, null).input;
  let rules: SpecRules | null = null;
  let wroteValues = false;
  let attemptedWrite = false;
  const failure = (
    errors: SpecErrors,
    status = 422,
    current: ProductSummary | null = null,
  ) => ({
    status,
    result: {
      ok: false,
      input: raw,
      errors,
      rules,
      current,
      partial: wroteValues,
    } satisfies SpecSaveResult,
  });
  try {
    const [settings, existing] = await Promise.all([
      readSpecDefinitions(admin),
      getProductSpecRecord(admin, id),
    ]);
    rules = settings.rules;
    if (!existing.product)
      return failure(
        { form: "This product no longer exists in your store." },
        404,
      );
    if (!rules) return failure({ form: settings.issues.join(" ") }, 409);
    const checked = validateSpecForm(entries, rules);
    if (!checked.ok) return failure(checked.errors);
    const changes = buildSpecMutations(existing.product, checked.values);
    if (changes.set.length) {
      attemptedWrite = true;
      const errors = await mutate(
        admin,
        SET_SPECIFICATIONS_MUTATION,
        changes.set,
        "metafieldsSet",
      );
      if (errors.length) return failure(mutationErrors(errors, changes.set));
      wroteValues = true;
    }
    if (changes.remove.length) {
      attemptedWrite = true;
      const errors = await mutate(
        admin,
        DELETE_SPECIFICATIONS_MUTATION,
        changes.remove,
        "metafieldsDelete",
      );
      if (errors.length)
        return failure(
          {
            ...mutationErrors(errors, changes.remove),
            form: wroteValues
              ? "Some changes were saved, but the fields you cleared could not be removed. Check the saved values below and retry."
              : "The fields you cleared could not be removed. Your input is kept.",
          },
          422,
          await readCurrent(admin, id),
        );
      wroteValues = true;
    }
    const saved = await getProductSpecRecord(admin, id);
    if (!saved.product)
      return failure(
        {
          form: "The product could not be read after saving. Your input is kept.",
        },
        409,
      );
    const input = specInputFromProduct(saved.product);
    const confirmed = validateSpecForm(specFormEntries(input), rules);
    if (
      !confirmed.ok ||
      JSON.stringify(confirmed.values) !== JSON.stringify(checked.values)
    ) {
      return failure(
        {
          form: "The saved values differ from this submission. Another change may have occurred. Review the current values before retrying.",
        },
        409,
        summarizeProduct(saved.product),
      );
    }
    return {
      status: 200,
      result: {
        ok: true,
        input,
        errors: {},
        rules,
        current: summarizeProduct(saved.product),
        partial: false,
      } satisfies SpecSaveResult,
    };
  } catch (error) {
    if (error instanceof Response) throw error;
    console.error(
      "Specification save failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return failure(
      {
        form: attemptedWrite
          ? "The save could not be confirmed. Your input is kept. Review the current saved values before trying again."
          : "Product settings or values could not be loaded. Your input is kept. Refresh the page and try again.",
      },
      502,
      attemptedWrite ? await readCurrent(admin, id) : null,
    );
  }
}
