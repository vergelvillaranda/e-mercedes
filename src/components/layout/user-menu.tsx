"use client";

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

export function UserMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Account menu — development placeholder"
          />
        }
      >
        <Avatar className="size-7" aria-hidden="true">
          <AvatarFallback className="text-xs font-medium">SA</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-2">
            <span className="block text-sm font-medium text-foreground">
              System Administrator
            </span>
            <span className="mt-1 block text-xs font-normal">
              Development placeholder · Auth not connected
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 py-1.5">
            Account actions unavailable
          </DropdownMenuLabel>
          {["Profile", "Change Password", "Preferences", "Sign Out"].map(
            (label) => (
              <DropdownMenuItem key={label} disabled className="px-3 py-2">
                {label}
              </DropdownMenuItem>
            ),
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
