"use client";

import { ReceiptText } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMnt } from "@/lib/format";
import type { IssueResult, ReceiptView } from "@/server/ebarimt";
import { getReceiptAction, reissueReceiptAction } from "@/server/ebarimt-actions";

/**
 * eBarimt receipt for a paid order. The lottery number exists only in the
 * response to the request that issued the receipt (never stored), so it is
 * shown once here; "show again" reissues the receipt after a confirmation.
 */
export function EbarimtPanel({ orderId, recipient, issuedDdtd }: { orderId: number; recipient: string; issuedDdtd: string | null }) {
  const [receipt, setReceipt] = useState<ReceiptView | null>(null);
  const [ddtd, setDdtd] = useState<string | null>(issuedDdtd);
  const [note, setNote] = useState<string | null>(null);
  const [confirmReissue, setConfirmReissue] = useState(false);
  const [pending, start] = useTransition();

  const handle = (r: IssueResult) => {
    switch (r.state) {
      case "issued":
        setReceipt(r.receipt);
        setDdtd(r.receipt.ddtd);
        setNote(null);
        break;
      case "already":
        setDdtd(r.ddtd);
        setNote("Баримт аль хэдийн гарсан. Сугалааны дугаарыг зөвхөн нэг удаа харуулдаг.");
        break;
      case "pending":
        setNote("Баримт гарч байна. Хэдэн минутын дараа дахин шалгана уу.");
        break;
      case "not_eligible":
        setNote("Энэ захиалгад баримт гаргах боломжгүй.");
        break;
      case "error":
        toast.error(r.message);
        break;
    }
  };

  return (
    <div className="rounded-2xl bg-card p-6 text-sm ring-1 ring-border">
      <h2 className="mb-2 flex items-center gap-2 font-sans text-sm font-medium">
        <ReceiptText className="size-4" /> eBarimt
      </h2>
      <p className="text-muted-foreground">{recipient}</p>

      {receipt ? (
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-muted-foreground">ДДТД</dt>
          <dd className="font-mono text-xs break-all">{receipt.ddtd}</dd>
          {receipt.lottery && (
            <>
              <dt className="text-muted-foreground">Сугалаа</dt>
              <dd className="font-mono text-base tracking-wider">{receipt.lottery}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Дүн</dt>
          <dd className="tabular-nums">
            {formatMnt(receipt.amountMnt)} (НӨАТ {formatMnt(Math.round(receipt.vat))})
          </dd>
          {!receipt.lottery && (
            <dd className="col-span-2 mt-1 text-muted-foreground">
              {receipt.org ? "Байгууллагын баримтад сугалаа олгогддоггүй." : "Баримт гарсан. eBarimt аппаас ДДТД-ээр харна уу."}
            </dd>
          )}
          {receipt.qrData && (
            <dd className="col-span-2 mt-3">
              <ReceiptQr data={receipt.qrData} />
              <p className="mt-2 text-xs text-muted-foreground">eBarimt аппаар уншуулж баримтаа бүртгүүлнэ үү.</p>
            </dd>
          )}
          <dd className="col-span-2 mt-2 text-xs text-muted-foreground">Сугалааны дугаар, QR-аа одоо хадгалж аваарай: дахин харуулахгүй.</dd>
        </dl>
      ) : ddtd ? (
        <div className="mt-4 space-y-2">
          <p>
            ДДТД: <span className="font-mono text-xs break-all">{ddtd}</span>
          </p>
          {note && <p className="text-muted-foreground">{note}</p>}
          {confirmReissue ? (
            <div className="space-y-2 rounded-xl bg-muted p-3">
              <p>Сугалааг дахин харуулахын тулд баримтыг цуцлаад шинээр гаргана. Үргэлжлүүлэх үү?</p>
              <div className="flex gap-2">
                <Button size="sm" className="rounded-full" disabled={pending} onClick={() => start(async () => handle(await reissueReceiptAction(orderId)))}>
                  {pending ? "Гаргаж байна…" : "Тийм, дахин гаргах"}
                </Button>
                <Button size="sm" variant="ghost" className="rounded-full" disabled={pending} onClick={() => setConfirmReissue(false)}>
                  Болих
                </Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="rounded-full" onClick={() => setConfirmReissue(true)}>
              Сугалааг дахин харах
            </Button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {note && <p className="text-muted-foreground">{note}</p>}
          <Button size="sm" className="rounded-full" disabled={pending} onClick={() => start(async () => handle(await getReceiptAction(orderId)))}>
            {pending ? "Гаргаж байна…" : "Баримт харах"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Renders the receipt's qrData locally (never sent anywhere, never stored). */
function ReceiptQr({ data }: { data: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    QRCode.toString(data, { type: "svg", margin: 1, errorCorrectionLevel: "M" })
      .then((svg) => live && setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [data]);
  if (failed) return <p className="text-xs text-muted-foreground">QR зурж чадсангүй. eBarimt аппаас ДДТД-ээр харна уу.</p>;
  return (
    <div className="size-44 rounded-xl bg-white p-2 ring-1 ring-border">
      {/* eslint-disable-next-line @next/next/no-img-element -- local data: URL, nothing to optimise */}
      {src ? <img src={src} alt="eBarimt баримтын QR код" className="size-full" /> : <div className="size-full animate-pulse rounded bg-muted" />}
    </div>
  );
}
