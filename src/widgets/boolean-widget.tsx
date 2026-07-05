import { type ReactElement } from "react";
import { Switch } from "@createrington/ui";

import type { WidgetProps } from "@/widgets/widget-props";

export function BooleanWidget({
  id,
  value,
  onChange,
}: WidgetProps<boolean>): ReactElement {
  return <Switch id={id} checked={value} onCheckedChange={onChange} />;
}
