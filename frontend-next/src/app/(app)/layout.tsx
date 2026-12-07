import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { getOrganization } from "@/lib/api/endpoints";
import { requireToken, requireUser } from "@/lib/auth/session";

export default async function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();
  const token = await requireToken();
  const organization = await getOrganization(token);

  return (
    <AppShell user={user} organization={organization}>
      {children}
    </AppShell>
  );
}
