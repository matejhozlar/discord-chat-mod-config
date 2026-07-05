import { type ReactElement } from "react";
import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
} from "@createrington/ui";
import { PlusIcon, Trash2Icon } from "lucide-react";

import type { ConfigModel, MergedNode } from "@/lib/model-types";
import type { RolePermsState } from "@/lib/config-state";
import { nodeByPath } from "@/lib/schema-model";
import { StringListWidget } from "@/widgets/string-list-widget";

export interface RolePermissionsWidgetProps {
  model: ConfigModel;
  guildIndex: number;
  roles: RolePermsState[];
  /** Validation messages per role index (empty/reserved/duplicate names). */
  roleIssues: Record<number, string[]>;
  onAdd: () => void;
  onUpdate: (roleIndex: number, role: Partial<RolePermsState>) => void;
  onRemove: (roleIndex: number) => void;
}

interface RoleRowProps {
  guildIndex: number;
  roleIndex: number;
  role: RolePermsState;
  errors: string[];
  mapNode: MergedNode | undefined;
  allowNode: MergedNode | undefined;
  denyNode: MergedNode | undefined;
  onUpdate: (role: Partial<RolePermsState>) => void;
  onRemove: () => void;
}

function RoleRow({
  guildIndex,
  roleIndex,
  role,
  errors,
  mapNode,
  allowNode,
  denyNode,
  onUpdate,
  onRemove,
}: RoleRowProps): ReactElement {
  const idBase = `field-guild-${guildIndex}-role-${roleIndex}`;
  const invalid = errors.length > 0;

  return (
    <div className="space-y-4 rounded-md border border-border p-4">
      <Field data-invalid={invalid || undefined}>
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            <FieldLabel htmlFor={`${idBase}-name`}>
              {mapNode?.keyLabel ?? "Role name or ID"}
            </FieldLabel>
            <Input
              id={`${idBase}-name`}
              value={role.name}
              onChange={(event): void => onUpdate({ name: event.target.value })}
              placeholder="e.g. Admins or a role ID"
              aria-invalid={invalid || undefined}
              spellCheck={false}
              className="max-w-72"
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemove}
            aria-label={`Remove role ${role.name || roleIndex + 1}`}
          >
            <Trash2Icon aria-hidden="true" />
            Remove
          </Button>
        </div>
        {invalid && (
          <FieldError errors={errors.map((message) => ({ message }))} />
        )}
      </Field>

      {allowNode && (
        <Field>
          <FieldLabel htmlFor={`${idBase}-allow`}>{allowNode.label}</FieldLabel>
          <StringListWidget
            node={allowNode}
            id={`${idBase}-allow`}
            value={role.allow}
            onChange={(allow): void => onUpdate({ allow })}
            invalid={false}
          />
          {allowNode.help && (
            <FieldDescription>{allowNode.help}</FieldDescription>
          )}
        </Field>
      )}

      {denyNode && (
        <Field>
          <FieldLabel htmlFor={`${idBase}-deny`}>{denyNode.label}</FieldLabel>
          <StringListWidget
            node={denyNode}
            id={`${idBase}-deny`}
            value={role.deny}
            onChange={(deny): void => onUpdate({ deny })}
            invalid={false}
          />
          {denyNode.help && (
            <FieldDescription>{denyNode.help}</FieldDescription>
          )}
        </Field>
      )}
    </div>
  );
}

/**
 * Editor for the open slashCommandPermissions.<Role> map: add, rename, and
 * remove role subtables, each with allow/deny chip lists. Serialized as nested
 * TOML subtables keyed by the role name.
 */
export function RolePermissionsWidget({
  model,
  guildIndex,
  roles,
  roleIssues,
  onAdd,
  onUpdate,
  onRemove,
}: RolePermissionsWidgetProps): ReactElement {
  const mapNode = nodeByPath(
    model.itemSchemas.guild,
    "slashCommandPermissions.*",
  );
  const allowNode = nodeByPath(model.itemSchemas.rolePerms, "allow");
  const denyNode = nodeByPath(model.itemSchemas.rolePerms, "deny");

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-medium">
          {mapNode?.label ?? "Role permissions"}
        </h4>
        {mapNode?.help && (
          <p className="mt-1 text-sm text-muted-foreground">{mapNode.help}</p>
        )}
      </div>
      {roles.length > 0 && (
        <div className="space-y-3">
          {roles.map((role, roleIndex) => (
            <RoleRow
              key={roleIndex}
              guildIndex={guildIndex}
              roleIndex={roleIndex}
              role={role}
              errors={roleIssues[roleIndex] ?? []}
              mapNode={mapNode}
              allowNode={allowNode}
              denyNode={denyNode}
              onUpdate={(update): void => onUpdate(roleIndex, update)}
              onRemove={(): void => onRemove(roleIndex)}
            />
          ))}
        </div>
      )}
      <Button type="button" variant="outline" size="sm" onClick={onAdd}>
        <PlusIcon aria-hidden="true" />
        Add {mapNode?.itemLabel?.toLowerCase() ?? "role"}
      </Button>
    </div>
  );
}
