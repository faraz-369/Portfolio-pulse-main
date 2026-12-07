"use client";

import { Button } from "@/components/ui/button";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section
      role="alert"
      className="mx-auto max-w-xl rounded-xl border border-danger/20 bg-danger-soft p-6"
    >
      <h1 className="text-lg font-semibold text-foreground">
        This page could not be loaded
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        The request failed. Check the API connection and try again. No changes
        were made by this page.
      </p>
      <Button className="mt-4" onClick={reset}>
        Try again
      </Button>
    </section>
  );
}
