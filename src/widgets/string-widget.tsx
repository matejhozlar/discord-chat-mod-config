import { type ReactElement } from "react";
import { Input } from "@createrington/ui";

import type { WidgetProps } from "@/widgets/widget-props";

export function StringWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string>): ReactElement {
  return (
    <Input
      id={id}
      value={value}
      onChange={(event): void => onChange(event.target.value)}
      placeholder={node.placeholder}
      aria-invalid={invalid || undefined}
      spellCheck={false}
    />
  );
}
