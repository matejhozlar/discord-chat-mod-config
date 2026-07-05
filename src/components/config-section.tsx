import { type ReactElement } from "react";
import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldGroup,
} from "@createrington/ui";
import { RotateCcwIcon } from "lucide-react";

import type { SectionModel } from "@/lib/model-types";
import type { ConfigState, LeafValue } from "@/lib/config-state";
import { isLeafType } from "@/lib/schema-types";
import { OptionField } from "@/components/option-field";

export interface ConfigSectionProps {
  section: SectionModel;
  state: ConfigState;
  issues: Record<string, string[]>;
  onChange: (path: string, value: LeafValue) => void;
  onReset: () => void;
  description?: string;
}

export function sectionAnchorId(sectionId: string): string {
  return `section-${sectionId}`;
}

export function ConfigSection({
  section,
  state,
  issues,
  onChange,
  onReset,
  description,
}: ConfigSectionProps): ReactElement {
  const values = state[section.file];
  const leaves = section.nodes.filter((node) => isLeafType(node.type));

  return (
    <Card id={sectionAnchorId(section.id)} className="scroll-mt-24">
      <CardHeader>
        <CardTitle>{section.title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        <CardAction>
          <Button type="button" variant="ghost" size="sm" onClick={onReset}>
            <RotateCcwIcon aria-hidden="true" />
            Reset
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          {leaves.map((node) => (
            <OptionField
              key={node.path}
              node={node}
              value={values[node.path] ?? ""}
              errors={issues[node.path] ?? []}
              onChange={(value): void => onChange(node.path, value)}
            />
          ))}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
