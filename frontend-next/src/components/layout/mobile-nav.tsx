"use client";

import { Menu } from "lucide-react";
import { useState } from "react";

import { Brand } from "@/components/layout/brand";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Role } from "@/lib/api/types";

export function MobileNav({
  role,
  organizationName,
}: {
  role: Role;
  organizationName: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden">
        <Menu aria-hidden="true" className="size-4" />
        <span className="sr-only">Open navigation</span>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader className="border-b px-4 py-3">
          <SheetTitle className="text-left">
            <Brand />
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-2 py-4">
          <SidebarNav role={role} onNavigate={() => setOpen(false)} />
        </div>
        <div className="border-t px-4 py-3">
          <p className="truncate text-xs font-medium text-foreground">
            {organizationName}
          </p>
          <p className="text-[11px] text-muted-foreground">Workspace</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
