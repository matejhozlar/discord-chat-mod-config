import { type ReactElement } from "react";
import {
  Badge,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@createrington/ui";

import type { MergedNode } from "@/lib/model-types";
import type { LeafValue } from "@/lib/config-state";
import { StringWidget } from "@/widgets/string-widget";
import { SecretWidget } from "@/widgets/secret-widget";
import { NumberWidget } from "@/widgets/number-widget";
import { NumberSliderWidget } from "@/widgets/number-slider-widget";
import { BooleanWidget } from "@/widgets/boolean-widget";
import { EnumWidget } from "@/widgets/enum-widget";
import { LocaleWidget } from "@/widgets/locale-widget";
import { StringListWidget } from "@/widgets/string-list-widget";
import { ColorWidget } from "@/widgets/color-widget";
import { ChannelIdWidget } from "@/widgets/channel-id-widget";

export interface OptionFieldProps {
  node: MergedNode;
  value: LeafValue;
  errors: string[];
  onChange: (value: LeafValue) => void;
  /** Disambiguates input ids when the same node renders repeatedly (guild cards). */
  idPrefix?: string;
}

function asString(value: LeafValue): string {
  return typeof value === "string" ? value : String(value);
}

function asNumber(value: LeafValue): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

function asBoolean(value: LeafValue): boolean {
  return value === true;
}

function asStringList(value: LeafValue): string[] {
  return Array.isArray(value) ? value : [];
}

/** Read-only stub for the JSON style fields; the validated editor is Phase 3. */
function JsonStyleStub({ value }: { value: string }): ReactElement {
  return (
    <pre className="max-h-40 overflow-auto rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
      {value}
    </pre>
  );
}

function control(
  node: MergedNode,
  id: string,
  value: LeafValue,
  onChange: (value: LeafValue) => void,
  invalid: boolean,
): ReactElement {
  const common = { node, id, invalid };
  switch (node.widget) {
    case "switch":
      return (
        <BooleanWidget
          {...common}
          value={asBoolean(value)}
          onChange={onChange}
        />
      );
    case "number":
      return (
        <NumberWidget {...common} value={asNumber(value)} onChange={onChange} />
      );
    case "number-slider":
      return (
        <NumberSliderWidget
          {...common}
          value={asNumber(value)}
          onChange={onChange}
        />
      );
    case "select":
      return (
        <EnumWidget {...common} value={asString(value)} onChange={onChange} />
      );
    case "locale":
      return (
        <LocaleWidget {...common} value={asString(value)} onChange={onChange} />
      );
    case "string-list":
      return (
        <StringListWidget
          {...common}
          value={asStringList(value)}
          onChange={onChange}
        />
      );
    case "color":
      return (
        <ColorWidget {...common} value={asString(value)} onChange={onChange} />
      );
    case "secret":
      return (
        <SecretWidget {...common} value={asString(value)} onChange={onChange} />
      );
    case "channel-id":
      return (
        <ChannelIdWidget
          {...common}
          value={asString(value)}
          onChange={onChange}
        />
      );
    case "json-style":
    case "discord-embed":
      return <JsonStyleStub value={asString(value)} />;
    default:
      return (
        <StringWidget {...common} value={asString(value)} onChange={onChange} />
      );
  }
}

export function OptionField({
  node,
  value,
  errors,
  onChange,
  idPrefix = "",
}: OptionFieldProps): ReactElement {
  const id = `field-${idPrefix}${node.path}`;
  const invalid = errors.length > 0;
  const description = node.help ?? node.comment ?? undefined;
  const horizontal = node.widget === "switch";
  const editable =
    node.widget !== "json-style" && node.widget !== "discord-embed";

  return (
    <Field
      orientation={horizontal ? "horizontal" : "vertical"}
      data-invalid={invalid || undefined}
    >
      {horizontal ? (
        <>
          <FieldContent>
            <FieldLabel htmlFor={id}>{node.label}</FieldLabel>
            {description && (
              <FieldDescription className="whitespace-pre-line">
                {description}
              </FieldDescription>
            )}
          </FieldContent>
          {control(node, id, value, onChange, invalid)}
        </>
      ) : (
        <>
          <FieldLabel htmlFor={id} className="items-center gap-2">
            {node.label}
            {!editable && <Badge variant="outline">Editable in Phase 3</Badge>}
          </FieldLabel>
          {control(node, id, value, onChange, invalid)}
          {description && (
            <FieldDescription className="whitespace-pre-line">
              {description}
            </FieldDescription>
          )}
        </>
      )}
      {invalid && (
        <FieldError errors={errors.map((message) => ({ message }))} />
      )}
    </Field>
  );
}
