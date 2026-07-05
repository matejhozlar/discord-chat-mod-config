import { type ReactElement } from "react";
import { Input } from "@createrington/ui";

import type { WidgetProps } from "@/widgets/widget-props";

/**
 * Range slider + number input, kept in sync, for the small bounded integers
 * (utcOffsetHours, commandLogMinPermissionLevel). Falls back to sane bounds if
 * a node without constraints ever gets this widget.
 */
export function NumberSliderWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<number>): ReactElement {
  const min = node.constraints?.min ?? 0;
  const max = node.constraints?.max ?? 100;
  const sliderValue = Math.min(Math.max(value, min), max);

  return (
    <div className="flex items-center gap-4">
      <input
        type="range"
        aria-label={node.label}
        min={min}
        max={max}
        step={1}
        value={sliderValue}
        onChange={(event): void => onChange(Number(event.target.value))}
        className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-secondary accent-primary"
      />
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        value={String(value)}
        min={min}
        max={max}
        onChange={(event): void => {
          const parsed = Number(event.target.value);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
        aria-invalid={invalid || undefined}
        className="w-24"
      />
    </div>
  );
}
