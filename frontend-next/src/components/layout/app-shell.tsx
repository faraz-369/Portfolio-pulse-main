import type { ReactNode } from "react";

import { Brand } from "@/components/layout/brand";
import { MobileNav } from "@/components/layout/mobile-nav";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";
import type { Organization, User } from "@/lib/api/types";

export function AppShell({
  user,
  organization,
  children,
}: {
  user: User;
  organization: Organization;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-muted">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-4">
          <SidebarNav role={user.role} />
        </div>
        <div className="border-t border-sidebar-border px-4 py-3">
          <p className="truncate text-xs font-medium text-foreground">
            {organization.name}
          </p>
          <p className="text-[11px] text-muted-foreground">Workspace</p>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-background px-4 lg:px-6">
          <MobileNav role={user.role} organizationName={organization.name} />
          <p className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground sm:block">
            {organization.name}
          </p>
          <div className="ml-auto">
            <UserMenu user={user} />
          </div>
        </header>

        <main
          id="main"
          className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
