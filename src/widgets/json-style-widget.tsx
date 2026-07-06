import { useMemo, type ReactElement } from "react";
import { Button } from "@createrington/ui";
import { BracesIcon, ListMinusIcon } from "lucide-react";

import type { WidgetProps } from "@/widgets/widget-props";
import { Textarea } from "@/components/ui/textarea";
import { jsonStyleIssues, JSON_STYLE_DEFAULT_KEYS } from "@/lib/json-style";

function reformat(value: string, indent: number | undefined): string | null {
  try {
    return JSON.stringify(JSON.parse(value), null, indent);
  } catch {
    return null;
  }
}

/**
 * Validated textarea for the 21 discordChatStyle JSON fields. Validation
 * errors surface through the shared zod pipeline (FieldError in option-field);
 * blank means "use the mod's default". The visual embed editor is a later
 * phase and swaps in behind the same node type.
 */
export function JsonStyleWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string>): ReactElement {
  const parseable = useMemo(
    () =>
      value.trim() !== "" &&
      jsonStyleIssues(
        value,
        node.constraints?.jsonRequiresKey ?? JSON_STYLE_DEFAULT_KEYS,
      ).length === 0,
    [value, node.constraints],
  );

  function apply(indent: number | undefined): void {
    const next = reformat(value, indent);
    if (next !== null && next !== value) onChange(next);
  }

  return (
    <div className="space-y-1.5">
      <Textarea
        id={id}
        value={value}
        onChange={(event): void => onChange(event.target.value)}
        placeholder={node.placeholder ?? "Blank uses the mod's default"}
        aria-invalid={invalid || undefined}
        spellCheck={false}
        rows={4}
        className="max-h-72 min-h-24 font-mono text-xs leading-relaxed whitespace-pre"
      />
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!parseable}
          onClick={(): void => apply(4)}
        >
          <BracesIcon aria-hidden="true" />
          Format
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!parseable}
          onClick={(): void => apply(undefined)}
        >
          <ListMinusIcon aria-hidden="true" />
          Minify
        </Button>
      </div>
    </div>
  );
}
