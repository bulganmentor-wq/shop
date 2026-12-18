"use client";

import { LayoutDashboard, LogOut, Package, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { authClient } from "@/lib/auth/client";

export type HeaderUser = { name: string; email: string; isAdmin: boolean } | null;

export function AccountMenu({ user }: { user: HeaderUser }) {
  const router = useRouter();
  if (!user) {
    return (
      <Button variant="ghost" size="icon" aria-label="Нэвтрэх" nativeButton={false} render={<Link href="/auth/sign-in" />}>
        <User className="size-5" />
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Миний бүртгэл" />}>
        <User className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">
            <div className="font-medium text-foreground">{user.name}</div>
            <div className="truncate text-xs font-normal text-muted-foreground">{user.email}</div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {user.isAdmin && (
          <DropdownMenuItem render={<Link href="/admin" />}>
            <LayoutDashboard /> Хянах самбар
          </DropdownMenuItem>
        )}
        <DropdownMenuItem render={<Link href="/account" />}>
          <User /> Миний бүртгэл
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/orders" />}>
          <Package /> Захиалгууд
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await authClient.signOut();
            router.replace("/");
            router.refresh();
          }}
        >
          <LogOut /> Гарах
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
