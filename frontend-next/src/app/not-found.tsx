import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="num text-xs font-medium tracking-[0.04em] text-muted-foreground uppercase">
        404
      </p>
      <h1 className="mt-2 text-xl font-semibold text-foreground">
        We couldn&apos;t find that page
      </h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        The link may be out of date, or the record isn&apos;t available to your
        organisation.
      </p>
      <Button className="mt-6" render={<Link href="/dashboard" />}>
        Back to dashboard
      </Button>
    </div>
  );
}
