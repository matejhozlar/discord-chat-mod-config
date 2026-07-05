import { type ReactElement } from "react";
import { Input } from "@createrington/ui";

import type { WidgetProps } from "@/widgets/widget-props";

const STRICT_HEX = /^#[0-9a-fA-F]{6}$/;

/** Native color picker + hex text input, kept in sync. */
export function ColorWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string>): ReactElement {
  const pickerValue = STRICT_HEX.test(value) ? value.toLowerCase() : "#000000";

  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`${node.label} picker`}
        value={pickerValue}
        onChange={(event): void => onChange(event.target.value)}
        className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-1"
      />
      <Input
        id={id}
        value={value}
        onChange={(event): void => onChange(event.target.value)}
        placeholder="#rrggbb"
        aria-invalid={invalid || undefined}
        spellCheck={false}
        className="w-32 font-mono"
      />
    </div>
  );
}
