import { useMemo, useRef, useState, type ReactElement } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@createrington/ui";
import { FileUpIcon, UploadIcon } from "lucide-react";

import type { ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import {
  ImportError,
  importConfigText,
  type ImportKind,
  type ImportResult,
} from "@/lib/import";
import { Textarea } from "@/components/ui/textarea";

export interface ImportDialogProps {
  model: ConfigModel;
  current: ConfigState;
  onImport: (state: ConfigState) => void;
}

const KIND_LABELS: Record<ImportKind, string> = {
  "toml-common": "Common config (discord_chat_mod-common.toml)",
  "toml-client": "Client config (discord_chat_mod-client.toml)",
  json: "Builder JSON export",
};

type ParseOutcome =
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ok"; result: ImportResult };

const MAX_SHOWN_WARNINGS = 30;

/**
 * Paste-or-upload import: the text is parsed live (TOML common/client or the
 * builder's JSON export, detected by content) and the summary shown before
 * anything is applied to the form.
 */
export function ImportDialog({
  model,
  current,
  onImport,
}: ImportDialogProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const outcome = useMemo<ParseOutcome>(() => {
    if (text.trim() === "") return { status: "empty" };
    try {
      return { status: "ok", result: importConfigText(model, text, current) };
    } catch (error) {
      if (error instanceof ImportError) {
        return { status: "error", message: error.message };
      }
      throw error;
    }
  }, [model, text, current]);

  function onFileSelected(files: FileList | null): void {
    const file = files?.[0];
    if (!file) return;
    void file.text().then(setText);
  }

  function apply(): void {
    if (outcome.status !== "ok") return;
    onImport(outcome.result.state);
    setText("");
    setOpen(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next): void => {
        setOpen(next);
        if (!next) setText("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UploadIcon aria-hidden="true" />
          Import
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import a config</DialogTitle>
          <DialogDescription>
            Paste or upload an existing TOML config (common or client, detected
            automatically) or a JSON export from this builder. Older configs are
            migrated; unknown options are ignored with a warning.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Textarea
            value={text}
            onChange={(event): void => setText(event.target.value)}
            placeholder="Paste TOML or builder JSON here"
            aria-label="Config to import"
            spellCheck={false}
            className="h-48 font-mono text-xs leading-relaxed"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".toml,.json,text/plain,application/json"
            className="hidden"
            onChange={(event): void => onFileSelected(event.target.files)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(): void => fileInputRef.current?.click()}
          >
            <FileUpIcon aria-hidden="true" />
            Upload file
          </Button>

          {outcome.status === "error" && (
            <Alert variant="destructive">
              <AlertTitle>Could not read this</AlertTitle>
              <AlertDescription>{outcome.message}</AlertDescription>
            </Alert>
          )}

          {outcome.status === "ok" && (
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">
                  {KIND_LABELS[outcome.result.kind]}
                </Badge>
                <span className="text-muted-foreground">
                  {outcome.result.warnings.length === 0
                    ? "Imports cleanly"
                    : `${outcome.result.warnings.length} ${
                        outcome.result.warnings.length === 1 ? "note" : "notes"
                      }`}
                </span>
              </div>
              {outcome.result.warnings.length > 0 && (
                <ul className="max-h-40 space-y-1 overflow-auto rounded-md border border-border p-2 text-xs text-muted-foreground">
                  {outcome.result.warnings
                    .slice(0, MAX_SHOWN_WARNINGS)
                    .map((warning, index) => (
                      <li key={index}>
                        <span className="font-mono">
                          {warning.path !== "" ? `${warning.path}: ` : ""}
                        </span>
                        {warning.message}
                      </li>
                    ))}
                  {outcome.result.warnings.length > MAX_SHOWN_WARNINGS && (
                    <li>
                      …and {outcome.result.warnings.length - MAX_SHOWN_WARNINGS}{" "}
                      more
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={(): void => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={outcome.status !== "ok"}
            onClick={apply}
          >
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
