import { type ReactElement } from "react";
import { Link } from "react-router-dom";
import { Button } from "@createrington/ui";

export function NotFoundPage(): ReactElement {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background text-foreground">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <Button asChild variant="link">
        <Link to="/">Back to the builder</Link>
      </Button>
    </div>
  );
}
