import { useMemo, useState, type ReactElement } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@createrington/ui";
import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react";

import type { ConfigFileId, ConfigModel } from "@/lib/model-types";
import type { ConfigState } from "@/lib/config-state";
import { serializeToml } from "@/lib/toml-serialize";

export interface LiveTomlPreviewProps {
  model: ConfigModel;
  state: ConfigState;
  errorCount: number;
}

function download(fileName: string, content: string): void {
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/toml" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Live preview of both TOML files, re-serialized on every edit. Secrets are
 * masked in the rendered preview; Copy and Download serialize with the real
 * values, since they produce the actual config files.
 */
export function LiveTomlPreview({
  model,
  state,
  errorCount,
}: LiveTomlPreviewProps): ReactElement {
  const [copied, setCopied] = useState<ConfigFileId | null>(null);

  const masked = useMemo(
    () => serializeToml(model, state, { maskSecrets: true }),
    [model, state],
  );

  function copy(file: ConfigFileId): void {
    const real = serializeToml(model, state)[file];
    void navigator.clipboard.writeText(real).then(() => {
      setCopied(file);
      window.setTimeout(() => setCopied(null), 1500);
    });
  }

  function save(file: ConfigFileId): void {
    download(model.files[file].fileName, serializeToml(model, state)[file]);
  }

  const files: ConfigFileId[] = ["common", "client"];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          Live TOML preview
          {errorCount > 0 ? (
            <Badge variant="destructive">
              {errorCount} invalid {errorCount === 1 ? "value" : "values"}
            </Badge>
          ) : (
            <Badge variant="secondary">Valid</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="common">
          <TabsList className="w-full">
            {files.map((file) => (
              <TabsTrigger key={file} value={file} className="flex-1">
                {file}
              </TabsTrigger>
            ))}
          </TabsList>
          {files.map((file) => (
            <TabsContent key={file} value={file} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {model.files[file].fileName}
                </span>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(): void => copy(file)}
                  >
                    {copied === file ? (
                      <CheckIcon aria-hidden="true" />
                    ) : (
                      <CopyIcon aria-hidden="true" />
                    )}
                    Copy
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(): void => save(file)}
                  >
                    <DownloadIcon aria-hidden="true" />
                    Download
                  </Button>
                </div>
              </div>
              <pre className="max-h-[65vh] overflow-auto rounded-md border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre">
                {masked[file]}
              </pre>
            </TabsContent>
          ))}
        </Tabs>
        <p className="mt-2 text-xs text-muted-foreground">
          Secrets are masked in the preview. Copy and Download use the real
          values.
        </p>
      </CardContent>
    </Card>
  );
}
