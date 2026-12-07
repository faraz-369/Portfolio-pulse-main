"use client";

import { ChevronDown, LogOut } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoutAction } from "@/lib/auth/actions";
import type { User } from "@/lib/api/types";
import { initials } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/nav";

export function UserMenu({ user }: { user: User }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <Avatar className="size-7">
          <AvatarFallback className="bg-secondary text-[11px] font-medium text-secondary-foreground">
            {initials(user.full_name)}
          </AvatarFallback>
        </Avatar>
        <span className="hidden text-left sm:block">
          <span className="block max-w-40 truncate text-xs font-medium text-foreground">
            {user.full_name}
          </span>
          <span className="block text-[11px] text-muted-foreground">
            {ROLE_LABELS[user.role]}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate text-sm font-medium">{user.full_name}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {user.email}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="p-0">
          <a
            href="/settings/account"
            className="flex w-full items-center px-2 py-1.5 text-sm"
          >
            Account settings
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={logoutAction}>
          <Button
            type="submit"
            variant="ghost"
            className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-sm font-normal text-danger hover:bg-danger-soft hover:text-danger"
          >
            <LogOut aria-hidden="true" className="size-3.5" />
            Sign out
          </Button>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
