import { useState, type ReactElement } from "react";
import { Badge, Input } from "@createrington/ui";
import { XIcon } from "lucide-react";

import type { WidgetProps } from "@/widgets/widget-props";

/** Tag/chip editor: Enter adds the trimmed entry, the chip's X removes it. */
export function StringListWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string[]>): ReactElement {
  const [draft, setDraft] = useState("");

  function add(): void {
    const entry = draft.trim();
    if (entry === "" || value.includes(entry)) return;
    onChange([...value, entry]);
    setDraft("");
  }

  function remove(index: number): void {
    onChange(value.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((entry, index) => (
            <Badge
              key={`${entry}-${index}`}
              variant="secondary"
              className="gap-1 pr-1"
            >
              <span className="font-mono">{entry}</span>
              <button
                type="button"
                aria-label={`Remove ${entry}`}
                onClick={(): void => remove(index)}
                className="rounded-sm p-0.5 hover:bg-accent hover:text-accent-foreground"
              >
                <XIcon aria-hidden="true" className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <Input
        id={id}
        value={draft}
        onChange={(event): void => setDraft(event.target.value)}
        onKeyDown={(event): void => {
          if (event.key === "Enter") {
            event.preventDefault();
            add();
          } else if (
            event.key === "Backspace" &&
            draft === "" &&
            value.length > 0
          ) {
            remove(value.length - 1);
          }
        }}
        onBlur={add}
        placeholder={node.placeholder ?? "Add an entry and press Enter"}
        aria-invalid={invalid || undefined}
        spellCheck={false}
      />
    </div>
  );
}
