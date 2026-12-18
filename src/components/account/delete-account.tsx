"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteAccountAction } from "@/server/account-actions";

export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [pending, start] = useTransition();
  const matches = confirm.trim().toLowerCase() === email.toLowerCase();

  return (
    <>
      <Button variant="outline" className="rounded-full text-destructive hover:text-destructive" onClick={() => setOpen(true)}>
        Бүртгэл устгах
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Бүртгэлээ устгах уу?</DialogTitle>
            <DialogDescription>
              Таны бүртгэл, сагс, хүслийн жагсаалт, сэтгэгдлүүд бүрмөсөн устна. Захиалгын түүх нягтлан бодох бүртгэлийн шаардлагаар
              таны нэргүйгээр хадгалагдана. Энэ үйлдлийг буцаах боломжгүй.
            </DialogDescription>
          </DialogHeader>
          <form
            id="delete-account"
            onSubmit={(e) => {
              e.preventDefault();
              if (!matches) return;
              start(async () => {
                // Success redirects home from the server action.
                const r = await deleteAccountAction(confirm);
                if (!r.ok) toast.error(r.error);
              });
            }}
          >
            <label className="grid gap-1.5">
              <span className="text-sm">
                Баталгаажуулахын тулд <span className="font-medium">{email}</span> гэж бичнэ үү
              </span>
              <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" inputMode="email" />
            </label>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Болих
            </Button>
            <Button type="submit" form="delete-account" variant="destructive" disabled={!matches || pending}>
              {pending ? "Устгаж байна…" : "Бүрмөсөн устгах"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
