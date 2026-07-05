import { useId, type ReactElement } from "react";
import { Input, Label, Switch } from "@createrington/ui";

import type { WidgetProps } from "@/widgets/widget-props";

/**
 * Channel-override input: empty inherits the guild's default channel; where the
 * schema captured a disable sentinel ("-1"), a switch writes/clears it.
 * pinnedStatusMessageChannelId has no sentinel (it is gated by the
 * enablePinnedStatusMessage toggle instead), so it renders without the switch.
 */
export function ChannelIdWidget({
  node,
  id,
  value,
  onChange,
  invalid,
}: WidgetProps<string>): ReactElement {
  const switchId = useId();
  const sentinel = node.constraints?.disableSentinel ?? null;
  const disabled = sentinel !== null && value === sentinel;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Input
        id={id}
        value={disabled ? "" : value}
        onChange={(event): void => onChange(event.target.value)}
        placeholder={disabled ? "Category disabled" : "Inherit default channel"}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        spellCheck={false}
        className="w-full max-w-72 font-mono"
      />
      {sentinel !== null && (
        <div className="flex items-center gap-2">
          <Switch
            id={switchId}
            checked={disabled}
            onCheckedChange={(checked): void =>
              onChange(checked ? sentinel : "")
            }
          />
          <Label
            htmlFor={switchId}
            className="text-xs font-normal text-muted-foreground"
          >
            Disable category
          </Label>
        </div>
      )}
    </div>
  );
}
