import { useMemo, useState, type ReactElement } from "react";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  Separator,
  Switch,
} from "@createrington/ui";
import {
  CheckCircle2Icon,
  ClipboardCheckIcon,
  DownloadIcon,
  FileJsonIcon,
} from "lucide-react";

import type { ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import type { LeafIssues } from "@/lib/build-zod";
import {
  evaluateCompleteness,
  type CompletenessFinding,
  type FindingLevel,
} from "@/lib/completeness";
import { exportJsonFile, exportTomlFiles } from "@/lib/export";
import { sectionAnchorId } from "@/components/config-section";

export interface CompletionReviewProps {
  model: ConfigModel;
  state: ConfigState;
  issues: LeafIssues;
}

const GROUPS: Array<{
  level: FindingLevel;
  title: string;
  description: string;
  badgeVariant: "destructive" | "default" | "secondary";
}> = [
  {
    level: "required",
    title: "Required to run",
    description: "The mod cannot do its job while these are empty.",
    badgeVariant: "destructive",
  },
  {
    level: "conditional",
    title: "Needed by an enabled feature",
    description: "A feature is switched on but missing its settings.",
    badgeVariant: "default",
  },
  {
    level: "suggestion",
    title: "Worth a look",
    description: "Values the mod will clamp or reset, and soft suggestions.",
    badgeVariant: "secondary",
  },
];

function FindingList({
  findings,
  onNavigate,
}: {
  findings: CompletenessFinding[];
  onNavigate: (finding: CompletenessFinding) => void;
}): ReactElement {
  return (
    <ul className="space-y-1">
      {findings.map((finding, index) => (
        <li key={`${finding.path}-${finding.guildIndex ?? ""}-${index}`}>
          <button
            type="button"
            onClick={(): void => onNavigate(finding)}
            className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground"
          >
            {finding.message}
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * Warn-but-allow finish review (PLAN.md section 4.7): lists what still needs
 * attention, grouped by how much it matters, and always offers the exports.
 * The mod clamps or resets anything invalid on load, so nothing blocks here.
 */
export function CompletionReview({
  model,
  state,
  issues,
}: CompletionReviewProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [includeSecrets, setIncludeSecrets] = useState(false);

  const findings = useMemo(
    () => (open ? evaluateCompleteness(model, state, issues) : []),
    [open, model, state, issues],
  );

  function navigate(finding: CompletenessFinding): void {
    setOpen(false);
    window.setTimeout(() => {
      document
        .getElementById(sectionAnchorId(finding.sectionId))
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  }

  const blockers = findings.filter((f) => f.level === "required").length;

  return (
    <Dialog
      open={open}
      onOpenChange={(next): void => {
        setOpen(next);
        if (!next) setIncludeSecrets(false);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <ClipboardCheckIcon aria-hidden="true" />
          Review &amp; export
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Review your config</DialogTitle>
          <DialogDescription>
            {findings.length === 0
              ? "Everything the mod needs is filled in."
              : blockers > 0
                ? "Some settings the mod needs are still empty. You can export anyway; the files stay valid."
                : "Nothing blocks the mod from running; a few things are worth a look."}
          </DialogDescription>
        </DialogHeader>

        {findings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-md border border-border p-3 text-sm text-muted-foreground">
            <CheckCircle2Icon aria-hidden="true" className="size-4 shrink-0" />
            Ready to download and drop into your server&apos;s config folder.
          </div>
        ) : (
          <div className="space-y-4">
            {GROUPS.map((group) => {
              const grouped = findings.filter(
                (finding) => finding.level === group.level,
              );
              if (grouped.length === 0) return null;
              return (
                <section key={group.level} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant={group.badgeVariant}>{group.title}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {group.description}
                    </span>
                  </div>
                  <FindingList findings={grouped} onNavigate={navigate} />
                </section>
              );
            })}
          </div>
        )}

        <Separator />

        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="export-include-secrets">
              Include secrets in the files
            </FieldLabel>
            <FieldDescription>
              Off by default: bot token and proxy password are written as empty
              strings so the files are safe to pass around. Turn on to export a
              ready-to-run config.
            </FieldDescription>
          </FieldContent>
          <Switch
            id="export-include-secrets"
            checked={includeSecrets}
            onCheckedChange={setIncludeSecrets}
          />
        </Field>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={(): void =>
              exportJsonFile(model, state, { includeSecrets })
            }
          >
            <FileJsonIcon aria-hidden="true" />
            JSON
          </Button>
          <Button
            type="button"
            onClick={(): void =>
              exportTomlFiles(model, state, { includeSecrets })
            }
          >
            <DownloadIcon aria-hidden="true" />
            Download TOML files
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
