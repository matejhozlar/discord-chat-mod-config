import type { MergedNode } from "@/lib/model-types";

/** Props every leaf widget receives from the option-field dispatcher. */
export interface WidgetProps<T> {
  node: MergedNode;
  id: string;
  value: T;
  onChange: (value: T) => void;
  invalid: boolean;
}
