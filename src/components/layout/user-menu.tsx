"use client";

import { NavigationLink as Link } from "./navigation-link";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import type { ShellUser } from "@/lib/auth/types";
import { logout } from "@/app/login/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu({ user, profileAvailable = true, settingsAvailable = false }: { user: ShellUser; profileAvailable?: boolean; settingsAvailable?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className="size-9 md:h-10 md:w-auto md:gap-2 md:px-2"
            aria-label="Account menu"
          />
        }
      >
        <Avatar className="size-7" aria-hidden="true">
          <AvatarFallback className="text-xs font-medium">{user.fullName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")}</AvatarFallback>
        </Avatar>
        <span className="hidden min-w-0 text-left md:block"><span className="block max-w-36 truncate text-xs font-semibold">{user.fullName}</span><span className="block text-[10px] font-normal text-muted-foreground">{user.roleName}</span></span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2">
            <span className="block text-sm font-medium text-foreground">
              {user.fullName}
            </span>
            <span className="mt-1 block text-xs font-normal">
              {user.username} · {user.roleName}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-1.5">
            Account
          </DropdownMenuLabel>
          {profileAvailable&&<DropdownMenuItem render={<Link href="/profile" />} className="px-3 py-2">Profile</DropdownMenuItem>}
          <DropdownMenuItem disabled className="px-3 py-2">Change Password</DropdownMenuItem>
          {settingsAvailable
            ? <DropdownMenuItem render={<Link href="/administration/settings" />} className="px-3 py-2">Preferences</DropdownMenuItem>
            : <DropdownMenuItem disabled className="px-3 py-2">Preferences</DropdownMenuItem>}
          <form action={logout} className="px-3 py-2"><Button type="submit" variant="outline" className="w-full">Sign out</Button></form>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
