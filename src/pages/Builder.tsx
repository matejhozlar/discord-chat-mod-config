import { type ReactElement } from "react";
import { useParams } from "react-router-dom";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Sensitive,
} from "@createrington/ui";

import { LATEST_VERSION } from "@/lib/versions";

export function BuilderPage(): ReactElement {
  const { version } = useParams();
  const activeVersion = version ?? LATEST_VERSION;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold">
              Discord Chat Mod Config Builder
            </h1>
            <Badge variant="secondary">v{activeVersion}</Badge>
          </div>
          <Button variant="outline" size="sm" disabled>
            Import
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <Card>
          <CardHeader>
            <CardTitle>Scaffold ready</CardTitle>
            <CardDescription>
              The builder UI lands in Phase 2. This route confirms the
              @createrington/ui theme renders under React 19.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Secret fields will mask their value like this:
            </p>
            <Sensitive value="example-bot-token-do-not-share" label="token" />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
