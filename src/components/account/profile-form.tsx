"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateNameAction } from "@/server/account-actions";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [pending, start] = useTransition();
  const dirty = value.trim() !== name && value.trim().length > 0;

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateNameAction(value);
          if (r.ok) {
            toast.success(r.message ?? "Хадгалагдлаа");
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      <label className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Нэр</span>
        <Input value={value} onChange={(e) => setValue(e.target.value)} maxLength={80} autoComplete="name" required />
      </label>
      <label className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Имэйл (өөрчлөх боломжгүй)</span>
        <Input value={email} readOnly disabled />
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" className="rounded-full" disabled={!dirty || pending}>
          {pending ? "Хадгалж байна…" : "Хадгалах"}
        </Button>
      </div>
    </form>
  );
}
