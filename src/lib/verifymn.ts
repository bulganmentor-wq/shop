import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Verify.MN client (QPay invoices). Facts verified against the official docs on
 * 2026-12-18: https://verify.mn/docs/qpay-invoice.md, qpay-status.md,
 * callback.md, errors.md.
 *
 * - POST /qpay/invoices with `Idempotency-Key`; retry 5xx/timeouts/409
 *   IDEMPOTENCY_IN_PROGRESS/424/429 with the SAME key and byte-identical body.
 * - Errors branch on HTTP status, then on the `code` field.
 * - There is no sandbox: VERIFY_MN_MODE=mock uses an in-memory fake (never in production).
 */
const BASE = "https://api.verify.mn";
const TIMEOUT_MS = 8_000;

export type InvoiceStatus = "OPEN" | "PAID" | "EXPIRED";
export type QPayUrl = { name: string; logo: string; link: string };

export type Invoice = {
  invoiceId: string;
  status: InvoiceStatus;
  amount: number;
  description: string;
  qrText?: string;
  qrImage?: string;
  urls?: QPayUrl[];
  paidAt?: string | null;
  expiresAt: string;
};

export type CreateInvoiceBody = { amount: number; description: string; callbackUrl?: string };

export class VerifyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "VerifyError";
  }
  /** Safe to retry with the same Idempotency-Key and body. */
  get retryable() {
    return (
      this.status === 0 ||
      this.status >= 500 ||
      this.status === 424 ||
      this.status === 429 ||
      (this.status === 409 && this.code === "IDEMPOTENCY_IN_PROGRESS")
    );
  }
  /** Needs the store owner (balance, settings, key, scope) — alert the admin. */
  get needsOwner() {
    return this.status === 401 || this.status === 402 || this.status === 403 || (this.status === 409 && this.code === "SETTINGS_INCOMPLETE");
  }
}

// ─── eBarimt (https://verify.mn/docs/ebarimt-receipt.md, checked 2026-12-18) ─
export type ReceiptItem = { name: string; qty: number; unitPrice: number };
export type IssueReceiptBody = {
  /** VAT-inclusive total; must equal the sum of `items`. */
  amount: number;
  name?: string;
  items?: ReceiptItem[];
  /** 7 digits: organisation receipt. Omitted: citizen receipt. */
  customerRegNo?: string;
  /** 8-digit citizen eBarimt code: the receipt lands in their account. */
  consumerNo?: string;
  paymentCode?: "BANK_TRANSFER" | "BANK_TRANSFER_QPAY" | "PAYMENT_CARD" | "CASH";
};
/**
 * `lottery` and `qrData` arrive only in the first response (null on a repeated
 * key) and must NOT be stored: they are shown to the shopper immediately.
 */
export type Receipt = {
  ddtd: string;
  status: string;
  amount: number;
  vat: number;
  lottery: string | null;
  qrData: string | null;
  date: string;
};

export interface VerifyClient {
  createInvoice(body: CreateInvoiceBody, idempotencyKey: string): Promise<Invoice>;
  getInvoice(invoiceId: string): Promise<Invoice>;
  issueReceipt(body: IssueReceiptBody, idempotencyKey: string): Promise<Receipt>;
  /** Cancels the whole receipt (status RETURNED). */
  returnReceipt(ddtd: string): Promise<{ ddtd: string; status: string }>;
}

// ─── Live ───────────────────────────────────────────────────────────────────
function liveClient(apiKey: string): VerifyClient {
  async function call<T>(path: string, init: { method: "GET" | "POST" | "DELETE"; body?: string; idempotencyKey?: string }): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
    if (init.body) headers["Content-Type"] = "application/json";
    if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        method: init.method,
        headers,
        body: init.body,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new VerifyError(0, timeout ? "TIMEOUT" : "NETWORK", timeout ? "Verify.MN хариу өгсөнгүй" : "Verify.MN-тэй холбогдож чадсангүй");
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new VerifyError(res.status, typeof data.code === "string" ? data.code : `HTTP_${res.status}`, typeof data.message === "string" ? data.message : `HTTP ${res.status}`);
    }
    return data as T;
  }
  return {
    createInvoice: (body, key) => call<Invoice>("/qpay/invoices", { method: "POST", body: serializeBody(body), idempotencyKey: key }),
    getInvoice: (id) => call<Invoice>(`/qpay/invoices/${encodeURIComponent(id)}`, { method: "GET" }),
    issueReceipt: (body, key) => call<Receipt>("/ebarimt/receipts", { method: "POST", body: serializeReceiptBody(body), idempotencyKey: key }),
    returnReceipt: (ddtd) => call<{ ddtd: string; status: string }>(`/ebarimt/receipts/${encodeURIComponent(ddtd)}`, { method: "DELETE" }),
  };
}

/** Fixed key order: a retry with the same key must send an identical body. */
export function serializeReceiptBody(b: IssueReceiptBody) {
  const o: Record<string, unknown> = { amount: b.amount };
  if (b.items) o.items = b.items.map((i) => ({ name: i.name, qty: i.qty, unitPrice: i.unitPrice }));
  else o.name = b.name;
  if (b.customerRegNo) o.customerRegNo = b.customerRegNo;
  if (b.consumerNo) o.consumerNo = b.consumerNo;
  if (b.paymentCode) o.paymentCode = b.paymentCode;
  return JSON.stringify(o);
}

/** Fixed field order so a retry sends a byte-identical body (422 IDEMPOTENCY_CONFLICT otherwise). */
export function serializeBody(b: CreateInvoiceBody) {
  return JSON.stringify(b.callbackUrl ? { amount: b.amount, description: b.description, callbackUrl: b.callbackUrl } : { amount: b.amount, description: b.description });
}

// ─── Mock (dev/test only) ───────────────────────────────────────────────────
type MockState = {
  invoices: Map<string, Invoice>;
  byKey: Map<string, { body: string; invoiceId: string }>;
  /** Test hooks: throw these errors on the next N create calls. */
  failNextCreates: VerifyError[];
  createCalls: number;
  receipts: Map<string, Receipt>;
  receiptKeys: Map<string, { body: string; ddtd: string }>;
  failNextReceipts: VerifyError[];
  receiptCalls: number;
  /** RESULT_UNKNOWN simulation: the receipt IS issued, but the caller gets a 424. */
  issueButLoseNext: number;
};

const g = globalThis as unknown as { __verifyMock?: MockState };
export function mockState(): MockState {
  g.__verifyMock ??= {
    invoices: new Map(),
    byKey: new Map(),
    failNextCreates: [],
    createCalls: 0,
    receipts: new Map(),
    receiptKeys: new Map(),
    failNextReceipts: [],
    receiptCalls: 0,
    issueButLoseNext: 0,
  };
  return g.__verifyMock;
}

/** Tests: reset all mock state. */
export function resetMock() {
  g.__verifyMock = undefined;
  return mockState();
}

// 1×1 transparent PNG: the mock has no real QR.
const MOCK_QR = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const mockClient: VerifyClient = {
  async createInvoice(body, key) {
    const s = mockState();
    s.createCalls++;
    const failure = s.failNextCreates.shift();
    if (failure) throw failure;
    const serialized = serializeBody(body);
    const seen = s.byKey.get(key);
    if (seen) {
      if (seen.body !== serialized) throw new VerifyError(422, "IDEMPOTENCY_CONFLICT", "Ижил түлхүүр өөр агуулгатай");
      return { ...s.invoices.get(seen.invoiceId)! };
    }
    if (body.amount < 100 || body.amount > 100_000_000 || body.description.length > 100) {
      throw new VerifyError(400, "VALIDATION_FAILED", "Талбар буруу");
    }
    const invoiceId = `mock-${randomUUID()}`;
    const inv: Invoice = {
      invoiceId,
      status: "OPEN",
      amount: body.amount,
      description: body.description,
      qrText: `MOCK-QR-${invoiceId}`,
      qrImage: MOCK_QR,
      urls: [{ name: "Mock bank", logo: "", link: `mockbank://q?qPay_QRcode=MOCK-QR-${invoiceId}` }],
      paidAt: null,
      expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
    };
    s.invoices.set(invoiceId, inv);
    s.byKey.set(key, { body: serialized, invoiceId });
    return { ...inv };
  },
  async getInvoice(id) {
    const inv = mockState().invoices.get(id);
    if (!inv) throw new VerifyError(404, "NOT_FOUND", "Нэхэмжлэх олдсонгүй");
    if (inv.status === "OPEN" && Date.parse(inv.expiresAt) < Date.now()) inv.status = "EXPIRED";
    return { ...inv };
  },
  async issueReceipt(body, key) {
    const s = mockState();
    s.receiptCalls++;
    const failure = s.failNextReceipts.shift();
    if (failure) throw failure;
    const serialized = serializeReceiptBody(body);
    const seen = s.receiptKeys.get(key);
    if (seen) {
      if (seen.body !== serialized) throw new VerifyError(422, "IDEMPOTENCY_CONFLICT", "Ижил түлхүүр өөр агуулгатай");
      // Repeated key: same receipt, lottery/qrData are null.
      return { ...s.receipts.get(seen.ddtd)!, lottery: null, qrData: null };
    }
    const itemsSum = body.items?.reduce((a, i) => a + i.qty * i.unitPrice, 0);
    if (body.amount <= 0 || (body.items ? itemsSum !== body.amount || body.items.length > 100 : !body.name)) {
      throw new VerifyError(400, "VALIDATION_FAILED", "Мөрүүдийн дүн нийт дүнтэй таарахгүй");
    }
    const ddtd = String(s.receipts.size + 1).padStart(33, "0");
    const receipt: Receipt = {
      ddtd,
      status: "ISSUED",
      amount: body.amount,
      vat: Math.round((body.amount / 11) * 100) / 100,
      lottery: body.customerRegNo ? null : `MK ${String(10_000_000 + s.receipts.size).slice(-8)}`,
      qrData: `MOCK-EBARIMT-${ddtd}`,
      date: new Date().toISOString().slice(0, 19).replace("T", " "),
    };
    s.receipts.set(ddtd, receipt);
    s.receiptKeys.set(key, { body: serialized, ddtd });
    if (s.issueButLoseNext > 0) {
      s.issueButLoseNext--;
      throw new VerifyError(424, "RESULT_UNKNOWN", "Баримт гарсан эсэх тодорхойгүй");
    }
    return { ...receipt };
  },
  async returnReceipt(ddtd) {
    const r = mockState().receipts.get(ddtd);
    if (!r) throw new VerifyError(404, "NOT_FOUND", "Баримт олдсонгүй");
    if (r.status === "RETURNED") throw new VerifyError(409, "ALREADY_RETURNED", "Баримт аль хэдийн цуцлагдсан");
    r.status = "RETURNED";
    return { ddtd, status: "RETURNED" };
  },
};

/** Mock only: simulate the shopper paying (optionally a different amount). */
export function mockPayInvoice(invoiceId: string, amount?: number) {
  const inv = mockState().invoices.get(invoiceId);
  if (!inv) throw new Error("mock invoice not found");
  inv.status = "PAID";
  inv.paidAt = new Date().toISOString();
  if (amount != null) inv.amount = amount;
}

export function isMockMode() {
  return env().VERIFY_MN_MODE === "mock";
}

export function verify(): VerifyClient {
  const e = env();
  if (e.VERIFY_MN_MODE === "mock") return mockClient;
  return liveClient(e.VERIFY_MN_API_KEY!);
}

// ─── Callback signature ─────────────────────────────────────────────────────
/**
 * `x-verify-signature: t=<unix>,s=<64 hex>`; s = HMAC-SHA256(secret, "<t>.<path>?<query>")
 * over the path and query exactly as received (no percent-decoding). |now - t| ≤ 300 s.
 * Accepts the current or the previous secret (rotation).
 */
export function verifySignature(header: string | null, pathAndQuery: string, secrets: (string | undefined)[], nowSec = Date.now() / 1000): boolean {
  const m = /^t=(\d+),s=([0-9a-f]{64})$/.exec(header ?? "");
  if (!m || Math.abs(nowSec - Number(m[1])) > 300) return false;
  const given = Buffer.from(m[2], "hex");
  let ok = false;
  for (const secret of secrets) {
    if (!secret) continue;
    const expected = createHmac("sha256", secret).update(`${m[1]}.${pathAndQuery}`).digest();
    if (expected.length === given.length && timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}

/** Test helper: builds a valid header. */
export function signForTest(pathAndQuery: string, secret: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},s=${createHmac("sha256", secret).update(`${t}.${pathAndQuery}`).digest("hex")}`;
}
