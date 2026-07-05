import { useMemo, type ReactElement } from "react";

import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import type { WidgetProps } from "@/widgets/widget-props";

export function LocaleWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string>): ReactElement {
  const options = useMemo<ComboboxOption[]>(
    () =>
      (node.enumValues ?? []).map((code) => ({
        value: code,
        label: node.enumLabels?.[code] ?? code,
      })),
    [node],
  );

  return (
    <Combobox
      id={id}
      options={options}
      value={value}
      onValueChange={onChange}
      placeholder="Select a locale"
      searchPlaceholder="Search locales"
      emptyText="No locale matches"
      invalid={invalid}
    />
  );
}
