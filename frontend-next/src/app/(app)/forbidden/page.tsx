import { ShieldX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Access denied" };

export default async function ForbiddenPage() {
  const user = await requireUser();

  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
      <span className="mb-4 flex size-11 items-center justify-center rounded-full bg-danger-soft text-danger">
        <ShieldX aria-hidden="true" className="size-5" />
      </span>
      <h1 className="text-xl font-semibold text-foreground">
        You don&apos;t have access to that
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Your role is <span className="font-medium">{user.role.replace(/_/g, " ")}</span>.
        If you need access, ask an administrator — permissions are enforced by
        the API, not by hidden buttons.
      </p>
      <Button className="mt-6" render={<Link href="/dashboard" />}>
        Back to dashboard
      </Button>
    </div>
  );
}
