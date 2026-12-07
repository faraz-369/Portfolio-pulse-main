"use client";

import { RotateCw, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";

export function ErrorState({
  title = "Something went wrong",
  message,
}: {
  title?: string;
  message?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border border-danger/20 bg-danger-soft px-6 py-12 text-center"
    >
      <TriangleAlert aria-hidden="true" className="mb-3 size-5 text-danger" />
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        {message ?? "The request failed. Nothing was changed."}
      </p>
      <Button
        variant="outline"
        size="sm"
        className="mt-4"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        <RotateCw aria-hidden="true" />
        {pending ? "Retrying…" : "Try again"}
      </Button>
    </div>
  );
}
