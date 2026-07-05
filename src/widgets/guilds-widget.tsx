import { type ReactElement } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldGroup,
} from "@createrington/ui";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";

import type { ConfigModel, MergedNode, SectionModel } from "@/lib/model-types";
import type { GuildState } from "@/lib/config-state";
import type { GuildIssues } from "@/lib/build-zod";
import type { ConfigStoreActions } from "@/lib/use-config-store";
import { isLeafType } from "@/lib/schema-types";
import { nodeByPath } from "@/lib/schema-model";
import { OptionField } from "@/components/option-field";
import { sectionAnchorId } from "@/components/config-section";
import { RolePermissionsWidget } from "@/widgets/role-permissions-widget";

export interface GuildsWidgetProps {
  section: SectionModel;
  model: ConfigModel;
  guilds: GuildState[];
  issues: GuildIssues[];
  actions: ConfigStoreActions;
}

const EMPTY_ISSUES: GuildIssues = { values: {}, roles: {} };

function guildLeafGroups(model: ConfigModel): {
  flat: MergedNode[];
  permissions: MergedNode[];
  overrides: MergedNode[];
} {
  const nodes = model.itemSchemas.guild.filter((node) => isLeafType(node.type));
  return {
    flat: nodes.filter((node) => !node.path.includes(".")),
    permissions: nodes.filter((node) =>
      node.path.startsWith("slashCommandPermissions."),
    ),
    overrides: nodes.filter((node) =>
      node.path.startsWith("channelOverrides."),
    ),
  };
}

interface GuildCardProps {
  model: ConfigModel;
  guild: GuildState;
  index: number;
  count: number;
  issues: GuildIssues;
  itemLabel: string;
  actions: ConfigStoreActions;
}

function GuildCard({
  model,
  guild,
  index,
  count,
  issues,
  itemLabel,
  actions,
}: GuildCardProps): ReactElement {
  const { flat, permissions, overrides } = guildLeafGroups(model);
  const idPrefix = `guild-${index}-`;
  const guildId = guild.values["guildId"];
  const title =
    typeof guildId === "string" && guildId !== ""
      ? guildId
      : `${itemLabel} ${index + 1}`;
  const errorCount =
    Object.values(issues.values).reduce((sum, list) => sum + list.length, 0) +
    Object.values(issues.roles).reduce((sum, list) => sum + list.length, 0);

  const renderLeaves = (nodes: MergedNode[]): ReactElement => (
    <FieldGroup>
      {nodes.map((node) => (
        <OptionField
          key={node.path}
          node={node}
          idPrefix={idPrefix}
          value={guild.values[node.path] ?? ""}
          errors={issues.values[node.path] ?? []}
          onChange={(value): void =>
            actions.setGuildLeaf(index, node.path, value)
          }
        />
      ))}
    </FieldGroup>
  );

  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate font-mono text-sm font-medium">{title}</h3>
          {errorCount > 0 && <Badge variant="destructive">{errorCount}</Badge>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={index === 0}
            onClick={(): void => actions.moveGuild(index, index - 1)}
            aria-label={`Move ${title} up`}
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={index === count - 1}
            onClick={(): void => actions.moveGuild(index, index + 1)}
            aria-label={`Move ${title} down`}
          >
            <ArrowDownIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(): void => actions.duplicateGuild(index)}
            aria-label={`Duplicate ${title}`}
          >
            <CopyIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(): void => actions.removeGuild(index)}
            aria-label={`Remove ${title}`}
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="mt-4">{renderLeaves(flat)}</div>

      <Accordion type="multiple" className="mt-2">
        <AccordionItem value="permissions">
          <AccordionTrigger>Slash command permissions</AccordionTrigger>
          <AccordionContent className="space-y-6 pt-2">
            {renderLeaves(permissions)}
            <RolePermissionsWidget
              model={model}
              guildIndex={index}
              roles={guild.roles}
              roleIssues={issues.roles}
              onAdd={(): void => actions.addRole(index)}
              onUpdate={(roleIndex, role): void =>
                actions.updateRole(index, roleIndex, role)
              }
              onRemove={(roleIndex): void =>
                actions.removeRole(index, roleIndex)
              }
            />
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="overrides">
          <AccordionTrigger>Channel overrides</AccordionTrigger>
          <AccordionContent className="pt-2">
            {renderLeaves(overrides)}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

/**
 * Editor for the repeatable [[guilds]] array: one card per Discord server with
 * add, remove, reorder, and duplicate. Serialized as repeated [[guilds]]
 * tables in source order.
 */
export function GuildsWidget({
  section,
  model,
  guilds,
  issues,
  actions,
}: GuildsWidgetProps): ReactElement {
  const guildsNode = nodeByPath(model.files.common.nodes, "guilds");
  const itemLabel = guildsNode?.itemLabel ?? "Server";

  return (
    <Card id={sectionAnchorId(section.id)} className="scroll-mt-24">
      <CardHeader>
        <CardTitle>{section.title}</CardTitle>
        <CardDescription>
          {guildsNode?.help ??
            "Add one entry per Discord server the mod should bridge with."}
        </CardDescription>
        <CardAction>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(): void => actions.resetSection(section.id)}
          >
            <RotateCcwIcon aria-hidden="true" />
            Reset
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {guilds.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No servers configured. The mod writes an example entry if the config
            has none; add one to bridge your Discord server.
          </p>
        )}
        {guilds.map((guild, index) => (
          <GuildCard
            key={index}
            model={model}
            guild={guild}
            index={index}
            count={guilds.length}
            issues={issues[index] ?? EMPTY_ISSUES}
            itemLabel={itemLabel}
            actions={actions}
          />
        ))}
        <Button type="button" variant="outline" onClick={actions.addGuild}>
          <PlusIcon aria-hidden="true" />
          Add {itemLabel.toLowerCase()}
        </Button>
      </CardContent>
    </Card>
  );
}
