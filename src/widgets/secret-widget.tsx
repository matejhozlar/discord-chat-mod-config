import { useState, type ReactElement } from "react";
import { Button, Input, Sensitive } from "@createrington/ui";
import { PencilIcon } from "lucide-react";

import type { WidgetProps } from "@/widgets/widget-props";

/**
 * Secret input per PLAN.md section 4.6: while a value is set and not being
 * edited, only the blurred Sensitive decoy is on screen (shoulder-surfing and
 * screenshot safe); Edit swaps in a real input that re-masks on blur.
 */
export function SecretWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string>): ReactElement {
  const [editing, setEditing] = useState(false);

  if (value === "" || editing) {
    return (
      <Input
        id={id}
        value={value}
        onChange={(event): void => onChange(event.target.value)}
        onBlur={(): void => setEditing(false)}
        placeholder={node.placeholder}
        aria-invalid={invalid || undefined}
        autoFocus={editing}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
      />
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Sensitive value={value} label={node.label} />
      <Button
        id={id}
        type="button"
        variant="ghost"
        size="sm"
        onClick={(): void => setEditing(true)}
      >
        <PencilIcon aria-hidden="true" />
        Edit
      </Button>
    </div>
  );
}
