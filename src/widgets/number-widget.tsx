import { useState, type ReactElement } from "react";
import { Input } from "@createrington/ui";

import type { WidgetProps } from "@/widgets/widget-props";

/**
 * Keeps a local draft so intermediate typing states ("", "-") don't destroy
 * the stored number; every parseable value commits immediately (out-of-range
 * included, so the zod error can point at it), and blur resnaps the draft.
 */
export function NumberWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<number>): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const { min, max } = node.constraints ?? {};

  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      value={draft ?? String(value)}
      min={min}
      max={max}
      onChange={(event): void => {
        const text = event.target.value;
        setDraft(text);
        const parsed = Number(text);
        if (text.trim() !== "" && Number.isFinite(parsed)) onChange(parsed);
      }}
      onBlur={(): void => setDraft(null)}
      aria-invalid={invalid || undefined}
      className="w-32"
    />
  );
}
