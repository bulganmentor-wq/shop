"use client";

import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** "Reindex embeddings" — MOCK (PDF §10): there are no embeddings; this only shows a notice. */
export function ReindexButton() {
  return (
    <Button
      variant="outline"
      onClick={() => toast.message("Хайлтын индекс шинэчлэгдлээ (жишээ). Хайлт Postgres дээр шууд ажилладаг тул тусдаа индекс шаардлагагүй.")}
    >
      <RefreshCw /> AI индекс шинэчлэх
    </Button>
  );
}
