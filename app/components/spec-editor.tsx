import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useFetcher } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { WEIGHT_UNITS } from "../lib/spec-rules.ts";
import type { SpecRules } from "../lib/spec-rules.ts";
import type { SpecErrors, SpecInput } from "../lib/spec-validation.ts";
import { specFormEntries } from "../lib/spec-validation.ts";
import type { SpecSaveResult } from "../models/save-specs.server.ts";

type Props = {
  initial: SpecInput;
  initialRules: SpecRules | null;
  issues: string[];
};
type InputElement = HTMLElement & { value: string };

function withMaterialRow(input: SpecInput): SpecInput {
  return {
    ...input,
    materials: input.materials.length ? [...input.materials] : [""],
  };
}

export function SpecEditor({ initial, initialRules, issues }: Props) {
  const shopify = useAppBridge();
  const fetcher = useFetcher<SpecSaveResult>();
  const [baseline, setBaseline] = useState(() => withMaterialRow(initial));
  const [input, setInput] = useState(() => withMaterialRow(initial));
  const inputRef = useRef(input);
  const rules = fetcher.data ? fetcher.data.rules : initialRules;
  const [errors, setErrors] = useState<SpecErrors>({});
  const [ready, setReady] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [pendingSubmit, setPendingSubmit] = useState(false);
  const [rowKeys, setRowKeys] = useState(() =>
    input.materials.map((_, index) => index),
  );
  const rowSequence = useRef(rowKeys.length);
  const form = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  const resetting = useRef(false);
  const handled = useRef<unknown>(null);
  const busy = fetcher.state !== "idle" || pendingSubmit;
  const dirty = JSON.stringify(input) !== JSON.stringify(baseline);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      ["s-number-field", "s-select", "s-text-field"].map((tag) =>
        customElements.whenDefined(tag),
      ),
    ).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    shopify.loading(busy);
    return () => {
      shopify.loading(false);
    };
  }, [busy, shopify]);

  useEffect(() => {
    const element = form.current;
    if (!element || !ready) return;
    const receive = (event: Event) => {
      if (submitted.current) return;
      const target = event
        .composedPath()
        .find(
          (node) =>
            node instanceof HTMLElement && node.hasAttribute("data-spec-field"),
        ) as InputElement | undefined;
      if (!target || typeof target.value !== "string") return;
      const key = target.getAttribute("data-spec-field");
      const current = inputRef.current;
      let next: SpecInput;
      if (key === "materials") {
        const index = Number(target.getAttribute("data-material-index"));
        if (
          !Number.isInteger(index) ||
          index < 0 ||
          index >= current.materials.length
        )
          return;
        next = {
          ...current,
          materials: current.materials.map((value, row) =>
            row === index ? target.value : value,
          ),
        };
      } else if (
        key === "weightValue" ||
        key === "weightUnit" ||
        key === "waterproofRating"
      ) {
        next = { ...current, [key]: target.value };
      } else return;
      inputRef.current = next;
      setInput(next);
    };
    element.addEventListener("input", receive);
    element.addEventListener("change", receive);
    return () => {
      element.removeEventListener("input", receive);
      element.removeEventListener("change", receive);
    };
  }, [formKey, ready]);

  useEffect(() => {
    const element = form.current;
    if (!element || !ready) return;
    for (const control of element.querySelectorAll<InputElement>(
      "[data-spec-field]",
    )) {
      const key = control.getAttribute("data-spec-field");
      if (key === "materials")
        control.value =
          input.materials[
            Number(control.getAttribute("data-material-index"))
          ] ?? "";
      else if (
        key === "weightValue" ||
        key === "weightUnit" ||
        key === "waterproofRating"
      )
        control.value = input[key];
    }
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, [input, ready, formKey]);

  useEffect(() => {
    const result = fetcher.data;
    if (fetcher.state !== "idle" || !result || handled.current === result)
      return;
    const frame = requestAnimationFrame(() => {
      handled.current = result;
      submitted.current = false;
      setPendingSubmit(false);
      setErrors(result.errors);
      if (result.input) {
        const next = withMaterialRow(result.input);
        inputRef.current = next;
        setInput(next);
        setRowKeys(next.materials.map(() => rowSequence.current++));
        if (result.ok) {
          resetting.current = true;
          form.current?.reset();
          resetting.current = false;
          setBaseline(next);
          setFormKey((key) => key + 1);
          shopify.toast.show("Product specifications saved");
        }
      }
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [fetcher.data, fetcher.state, shopify]);

  const updateMaterials = (materials: string[], keys: number[]) => {
    const next = { ...inputRef.current, materials };
    inputRef.current = next;
    setInput(next);
    setRowKeys(keys);
    setErrors((current) => ({
      ...current,
      materials: undefined,
      materialItems: undefined,
    }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();
    if (submitted.current || busy || !rules) return;
    submitted.current = true;
    setPendingSubmit(true);
    const body = new FormData();
    for (const [key, value] of specFormEntries(inputRef.current))
      body.append(key, value);
    void fetcher.submit(body, { method: "post" });
  };

  const discard = (event: FormEvent<HTMLFormElement>) => {
    if (resetting.current) return;
    if (submitted.current || busy) {
      event.preventDefault();
      return;
    }
    const next = withMaterialRow(baseline);
    inputRef.current = next;
    setInput(next);
    setRowKeys(next.materials.map(() => rowSequence.current++));
    setErrors({});
    setFormKey((key) => key + 1);
  };

  const unit = WEIGHT_UNITS.find((item) => item.value === input.weightUnit);
  const unlistedRating =
    input.waterproofRating !== "" &&
    !rules?.ratingChoices.includes(input.waterproofRating);

  return (
    <>
      <s-button
        slot="primary-action"
        onClick={() => form.current?.requestSubmit()}
        loading={busy || undefined}
        disabled={!ready || !rules || !dirty || busy || undefined}
      >
        Save specifications
      </s-button>
      <s-button
        slot="secondary-actions"
        onClick={() => form.current?.reset()}
        disabled={!dirty || busy || undefined}
      >
        Discard changes
      </s-button>
      {!rules && (
        <s-banner
          heading="Specification settings need attention"
          tone="warning"
        >
          <s-paragraph>
            {issues.length
              ? issues.join(" ")
              : "Reload this page after the store's product specification settings are corrected."}
          </s-paragraph>
          <s-link href="/app">Open Products to check setup</s-link>
        </s-banner>
      )}
      {errors.form && (
        <s-banner heading="Specifications were not fully saved" tone="critical">
          {errors.form}
        </s-banner>
      )}
      {!ready ? (
        <s-section heading="Specifications">
          <s-spinner accessibilityLabel="Loading specification fields" />
        </s-section>
      ) : (
        <form
          key={formKey}
          ref={form}
          method="post"
          data-save-bar
          onSubmitCapture={submit}
          onReset={discard}
          noValidate
        >
          <fieldset
            disabled={busy || !rules}
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
          >
            <s-section heading="Product specifications">
              <s-stack direction="block" gap="base">
                <s-grid gridTemplateColumns="2fr 1fr" gap="base">
                  <s-number-field
                    name="weightValue"
                    label="Weight"
                    data-spec-field="weightValue"
                    value={input.weightValue}
                    error={errors.weightValue}
                    inputMode="decimal"
                    disabled={busy || !rules || undefined}
                    min={
                      rules && unit
                        ? rules.weight.minGrams / unit.grams
                        : undefined
                    }
                    max={
                      rules && unit
                        ? rules.weight.maxGrams / unit.grams
                        : undefined
                    }
                  />
                  <s-select
                    name="weightUnit"
                    label="Unit"
                    data-spec-field="weightUnit"
                    value={input.weightUnit}
                    error={errors.weightUnit}
                    disabled={busy || !rules || undefined}
                  >
                    {!unit && (
                      <s-option value={input.weightUnit} disabled>
                        Unrecognized unit: {input.weightUnit}
                      </s-option>
                    )}
                    {WEIGHT_UNITS.map((item) => (
                      <s-option key={item.value} value={item.value}>
                        {item.label}
                      </s-option>
                    ))}
                  </s-select>
                </s-grid>
                {rules && (
                  <s-paragraph>
                    Allowed weight: {rules.weight.minGrams} g to{" "}
                    {rules.weight.maxGrams} g. Leave the amount empty to remove
                    it.
                  </s-paragraph>
                )}
                <s-select
                  name="waterproofRating"
                  label="Waterproof rating"
                  data-spec-field="waterproofRating"
                  value={input.waterproofRating}
                  error={errors.waterproofRating}
                  disabled={busy || !rules || undefined}
                >
                  <s-option value="">Not set</s-option>
                  {unlistedRating && (
                    <s-option value={input.waterproofRating} disabled>
                      Previous selection: {input.waterproofRating}
                    </s-option>
                  )}
                  {rules?.ratingChoices.map((choice) => (
                    <s-option key={choice} value={choice}>
                      {choice}
                    </s-option>
                  ))}
                </s-select>
                <s-heading>Materials</s-heading>
                {input.materials.map((material, index) => (
                  <s-grid
                    key={rowKeys[index]}
                    gridTemplateColumns="1fr auto"
                    gap="base"
                    alignItems="end"
                  >
                    <s-text-field
                      name="materials"
                      label={`Material ${index + 1}`}
                      data-spec-field="materials"
                      data-material-index={index}
                      value={material}
                      disabled={busy || !rules || undefined}
                      error={
                        errors.materialItems?.[index] ??
                        (index === 0 ? errors.materials : undefined)
                      }
                    />
                    <s-button
                      type="button"
                      disabled={busy || !rules || undefined}
                      onClick={() => {
                        if (submitted.current) return;
                        const remaining = inputRef.current.materials.filter(
                          (_, row) => row !== index,
                        );
                        updateMaterials(
                          remaining.length ? remaining : [""],
                          remaining.length
                            ? rowKeys.filter((_, row) => row !== index)
                            : [rowSequence.current++],
                        );
                      }}
                    >
                      Remove
                    </s-button>
                  </s-grid>
                ))}
                <s-button
                  type="button"
                  disabled={
                    busy ||
                    !rules ||
                    input.materials.length >=
                      (rules?.materials.maxItems ?? 12) ||
                    undefined
                  }
                  onClick={() => {
                    if (submitted.current) return;
                    updateMaterials(
                      [...inputRef.current.materials, ""],
                      [...rowKeys, rowSequence.current++],
                    );
                  }}
                >
                  Add material
                </s-button>
                {rules && (
                  <s-paragraph>
                    Use up to {rules.materials.maxItems} different materials,
                    with up to {rules.materials.maxLength} characters each.
                    Empty rows are removed on save.
                  </s-paragraph>
                )}
              </s-stack>
            </s-section>
            <button type="submit" hidden disabled={busy || !rules}>
              Save specifications
            </button>
          </fieldset>
        </form>
      )}
      {fetcher.data && !fetcher.data.ok && fetcher.data.current && (
        <s-section heading="Current saved specifications">
          <s-paragraph>
            Weight: {fetcher.data.current.weight ?? "Not set"}
          </s-paragraph>
          <s-paragraph>
            Waterproof rating:{" "}
            {fetcher.data.current.waterproofRating ?? "Not set"}
          </s-paragraph>
          <s-paragraph>
            Materials: {fetcher.data.current.materials.join(", ") || "Not set"}
          </s-paragraph>
        </s-section>
      )}
    </>
  );
}
