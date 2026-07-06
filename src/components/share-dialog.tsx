import { useMemo, useState, type ReactElement } from "react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  Input,
  Switch,
} from "@createrington/ui";
import { CheckIcon, CopyIcon, Share2Icon } from "lucide-react";

import type { ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import { leafNodes } from "@/lib/schema-model";
import { buildShareUrl, encodeShareState } from "@/lib/share-codec";

export interface ShareDialogProps {
  model: ConfigModel;
  state: ConfigState;
}

function hasSecretValues(model: ConfigModel, state: ConfigState): boolean {
  return leafNodes(model, "common").some(
    (node) => node.secret && state.common[node.path] !== "",
  );
}

/**
 * Self-contained share links: the whole config travels in the URL hash as a
 * compressed diff from defaults, so nothing is stored anywhere. Secrets stay
 * out of the link unless explicitly included.
 */
export function ShareDialog({ model, state }: ShareDialogProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [copied, setCopied] = useState(false);

  const url = useMemo(() => {
    if (!open) return "";
    const encoded = encodeShareState(model, state, { includeSecrets });
    return buildShareUrl(window.location.origin, encoded, model.version);
  }, [open, model, state, includeSecrets]);

  const secretsPresent = hasSecretValues(model, state);

  function copy(): void {
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next): void => {
        setOpen(next);
        if (!next) setIncludeSecrets(false);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Share2Icon aria-hidden="true" />
          Share
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Share this config</DialogTitle>
          <DialogDescription>
            The link contains the whole config (as a compressed diff from the
            defaults) in the URL itself; no account and no server involved.
            Opening it restores the form exactly as it is now.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={url}
              aria-label="Share link"
              className="font-mono text-xs"
              onFocus={(event): void => event.target.select()}
            />
            <Button type="button" variant="outline" onClick={copy}>
              {copied ? (
                <CheckIcon aria-hidden="true" />
              ) : (
                <CopyIcon aria-hidden="true" />
              )}
              Copy
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {url.length.toLocaleString()} characters
          </p>

          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor="share-include-secrets">
                Include secrets
              </FieldLabel>
              <FieldDescription>
                Bot token and proxy password are left out of the link unless you
                turn this on.
              </FieldDescription>
            </FieldContent>
            <Switch
              id="share-include-secrets"
              checked={includeSecrets}
              onCheckedChange={setIncludeSecrets}
            />
          </Field>

          {includeSecrets && secretsPresent && (
            <Alert variant="destructive">
              <AlertTitle>This link now carries your bot token</AlertTitle>
              <AlertDescription>
                Anyone who sees the link can read the secret values. Only share
                it over a channel you trust.
              </AlertDescription>
            </Alert>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
