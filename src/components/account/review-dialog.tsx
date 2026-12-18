"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { submitReviewAction } from "@/server/account-actions";

type Existing = { rating: number; title: string; body: string } | undefined;

const LABELS = ["", "Муу", "Дунд зэрэг", "Сайн", "Маш сайн", "Гайхалтай"];

export function ReviewButton({ productId, productName, existing }: { productId: number; productName: string; existing: Existing }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={existing ? "ghost" : "outline"} className="rounded-full" onClick={() => setOpen(true)}>
        {existing ? "Сэтгэгдэл засах" : "Сэтгэгдэл бичих"}
      </Button>
      {open && <ReviewDialog productId={productId} productName={productName} existing={existing} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReviewDialog({ productId, productName, existing, onClose }: { productId: number; productName: string; existing: Existing; onClose: () => void }) {
  const router = useRouter();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [pending, start] = useTransition();
  const shown = hover || rating;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Сэтгэгдэл засах" : "Сэтгэгдэл бичих"}</DialogTitle>
          <DialogDescription>{productName}. Таны сэтгэгдэл нэрийн эхний хэсэг, овгийн эхний үсгээр шууд нийтлэгдэнэ.</DialogDescription>
        </DialogHeader>
        <form
          id="review-form"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!rating) return toast.error("Од сонгоно уу");
            start(async () => {
              const r = await submitReviewAction({ productId, rating, title, body });
              if (r.ok) {
                toast.success(r.message ?? "Хадгалагдлаа");
                onClose();
                router.refresh();
              } else toast.error(r.error);
            });
          }}
        >
          <fieldset>
            <legend className="mb-2 text-xs text-muted-foreground">Үнэлгээ *</legend>
            <div className="flex items-center gap-3">
              <div role="radiogroup" aria-label="Үнэлгээ" className="flex" onMouseLeave={() => setHover(0)}>
                {[1, 2, 3, 4, 5].map((i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={rating === i}
                    aria-label={`${i} од`}
                    className="p-1"
                    onMouseEnter={() => setHover(i)}
                    onClick={() => setRating(i)}
                  >
                    <Star className={cn("size-7 transition-colors", i <= shown ? "text-caramel" : "text-border")} fill="currentColor" strokeWidth={0} />
                  </button>
                ))}
              </div>
              <span className="text-sm text-muted-foreground">{LABELS[shown]}</span>
            </div>
          </fieldset>
          <label className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">Гарчиг</span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Жишээ: Өдөр бүр хэрэглэдэг" />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">Сэтгэгдэл *</span>
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={5} required />
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Болих
          </Button>
          <Button type="submit" form="review-form" disabled={pending || !rating || body.trim().length < 3}>
            {pending ? "Хадгалж байна…" : "Нийтлэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
