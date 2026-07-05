import { type ReactElement } from "react";
import { Button } from "@createrington/ui";

import type { SectionModel } from "@/lib/model-types";
import { sectionAnchorId } from "@/components/config-section";

export interface SectionNavProps {
  sections: SectionModel[];
}

export function SectionNav({ sections }: SectionNavProps): ReactElement {
  return (
    <nav aria-label="Config sections" className="flex flex-col gap-1">
      {sections.map((section) => (
        <Button
          key={section.id}
          type="button"
          variant="ghost"
          size="sm"
          className="justify-start text-muted-foreground hover:text-foreground"
          onClick={(): void => {
            document
              .getElementById(sectionAnchorId(section.id))
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        >
          {section.title}
        </Button>
      ))}
    </nav>
  );
}
