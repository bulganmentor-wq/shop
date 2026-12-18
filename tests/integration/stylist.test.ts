import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

Object.assign(process.env, {
  NEXT_PUBLIC_APP_URL: "https://shop.test",
  DATABASE_URL: "postgres://unused",
  NEON_AUTH_BASE_URL: "https://auth.test",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(40),
  OPENAI_API_KEY: "sk-test",
  FINGERPRINT_SECRET_API_KEY: "fp-test",
});

const holder = vi.hoisted(() => ({
  db: undefined as unknown,
  // Fake OpenAI: each create() call shifts the next scripted round.
  rounds: [] as unknown[][],
  bodies: [] as Record<string, unknown>[],
  fail: false,
}));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/auth/guards", () => ({ getSessionUser: async () => null }));
vi.mock("openai", () => ({
  default: class {
    responses = {
      create: async (body: Record<string, unknown>) => {
        holder.bodies.push(structuredClone(body));
        if (holder.fail) throw new Error("upstream 500");
        const events = holder.rounds.shift() ?? textRound("Сайн байна уу");
        return (async function* () {
          for (const e of events) yield e;
        })();
      },
    };
  },
}));

function textRound(text: string) {
  return [
    { type: "response.output_text.delta", delta: text },
    { type: "response.completed", response: { output: [{ type: "message", id: "m1", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] } },
  ];
}
function toolRound(name: string, args: unknown, preface = "") {
  const call = { type: "function_call", id: "fc1", call_id: "call_1", name, arguments: JSON.stringify(args), status: "completed" };
  return [...(preface ? [{ type: "response.output_text.delta", delta: preface }] : []), { type: "response.completed", response: { output: [call] } }];
}

import { GET, POST } from "@/app/api/chat/route";
import { consumeCredit, creditsLeft, refundCredit } from "@/server/ai-credits";
import { getActiveCatalog } from "@/server/catalog";
import { runStylist, runTool, type ChatEvent, type ChatOrder } from "@/server/stylist";
import { setVisitorLookupForTest, verifyVisitor } from "@/server/visitor";
import { testDb } from "../helpers/pglite";

let t: Awaited<ReturnType<typeof testDb>>;
let eventSeq = 0;
const freshEvent = () => `evt-${Date.now()}-${++eventSeq}`;
type Ev = { timestamp: number; replayed?: boolean; bot?: "bad" | "good" | "not_detected"; url?: string; identification?: { visitor_id: string } };
let events: Record<string, Ev> = {};
/** Registers a fake Fingerprint event for a visitor and returns its id. */
const ev = (visitor: string, over: Partial<Ev> = {}) => {
  const id = freshEvent();
  events[id] = { timestamp: Date.now(), bot: "not_detected", replayed: false, url: "https://shop.test/", identification: { visitor_id: visitor }, ...over };
  return id;
};

beforeEach(async () => {
  t = await testDb();
  holder.db = t.db;
  holder.rounds = [];
  holder.bodies = [];
  holder.fail = false;
  events = {};
  setVisitorLookupForTest(async (id) => {
    const e = events[id];
    if (!e) throw Object.assign(new Error("not found"), { statusCode: 404 });
    return e;
  });
  await t.client.exec(`
    insert into categories(slug, name) values ('ceramics', 'Керамик');
    insert into products(slug, name, category_id, description, brand, status) values ('mug', 'Аяга', 1, 'd', 'Maison', 'active'), ('vase', 'Ваар', 1, 'd', 'Maison', 'active'), ('hidden', 'Ноорог', 1, 'd', 'Maison', 'draft');
    insert into product_variants(product_id, sku, size, price_mnt, stock) values (1, 'MUG', null, 35000, 5), (2, 'VASE-S', 'S', 60000, 2), (2, 'VASE-L', 'L', 90000, 0), (3, 'HID', null, 1000, 1);
  `);
});
afterEach(() => vi.unstubAllEnvs());

const post = (body: unknown) => POST(new Request("https://shop.test/api/chat", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
const msg = (content = "Сайн уу") => [{ role: "user" as const, content }];
async function readAll(res: Response): Promise<ChatEvent[]> {
  const text = await res.text();
  return text.split("\n").filter(Boolean).map((l) => JSON.parse(l) as ChatEvent);
}

describe("daily credits (3 per visitor)", () => {
  it("concurrent consumption never exceeds the limit", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeCredit("v1")));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(await creditsLeft("v1")).toBe(0);
    expect(await creditsLeft("v2")).toBe(3); // other visitors unaffected
  });

  it("refund gives one back and never goes below zero", async () => {
    await consumeCredit("v1");
    await refundCredit("v1");
    await refundCredit("v1");
    expect(await creditsLeft("v1")).toBe(3);
  });

  it("concurrent POSTs: exactly 3 get a stream, the rest 429", async () => {
    const responses = await Promise.all(Array.from({ length: 6 }, () => post({ eventId: ev("v9"), messages: msg() })));
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 200, 429, 429, 429]);
    const bodies = await Promise.all(responses.map((r) => r.text()));
    expect(bodies.filter((b) => b.includes('"type":"done"'))).toHaveLength(3);
    expect(await creditsLeft("v9")).toBe(0);
  });

  it("an OpenAI failure refunds the credit", async () => {
    holder.fail = true;
    const res = await post({ eventId: ev("v3"), messages: msg() });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-credits-left")).toBe("2");
    const out = await readAll(res);
    expect(out.at(-1)?.type).toBe("error");
    expect(await creditsLeft("v3")).toBe(3);
  });

  it("GET reports credits without consuming the event", async () => {
    const id = ev("v4");
    const r = await GET(new Request("https://shop.test/api/chat", { headers: { "x-fp-event-id": id } }));
    expect(await r.json()).toEqual({ left: 3 });
    expect((await post({ eventId: id, messages: msg() })).status).toBe(200);
  });
});

describe("visitor verification (Fingerprint)", () => {
  it("visitor id comes from the server lookup; malformed, unknown, replayed, stale or reused events are rejected", async () => {
    expect(await verifyVisitor("x", { consume: true })).toMatchObject({ ok: false, status: 400 });
    expect(await verifyVisitor("unknown-event-1", { consume: true })).toMatchObject({ ok: false, status: 403 });
    expect(await verifyVisitor(ev("v", { replayed: true }), { consume: true })).toMatchObject({ ok: false, status: 403 });
    expect(await verifyVisitor(ev("v", { timestamp: Date.now() - 11 * 60_000 }), { consume: true })).toMatchObject({ ok: false, status: 403 });
    expect(await verifyVisitor(ev("v", { identification: undefined }), { consume: true })).toMatchObject({ ok: false, status: 403 });

    const id = ev("real-visitor");
    expect(await verifyVisitor(id, { consume: true })).toEqual({ ok: true, visitorId: "real-visitor" });
    expect(await verifyVisitor(id, { consume: true })).toMatchObject({ ok: false, status: 403 }); // replay of a used id
  });

  it("production blocks bad bots and events from another site", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await verifyVisitor(ev("v", { bot: "bad" }), { consume: true })).toMatchObject({ ok: false, status: 403 });
    expect(await verifyVisitor(ev("v", { url: "https://evil.test/" }), { consume: true })).toMatchObject({ ok: false, status: 403 });
    expect(await verifyVisitor(ev("v"), { consume: true })).toMatchObject({ ok: true });
  });

  it("POST validates size and shape before touching credits", async () => {
    expect((await post({ eventId: ev("v5"), messages: [] })).status).toBe(400);
    expect((await post({ eventId: ev("v5"), messages: msg("x".repeat(2001)) })).status).toBe(400);
    expect((await post({ eventId: ev("v5"), messages: Array.from({ length: 21 }, () => ({ role: "user", content: "a" })) })).status).toBe(400);
    expect((await post({ eventId: ev("v5"), messages: [{ role: "assistant", content: "a" }] })).status).toBe(400);
    expect(await creditsLeft("v5")).toBe(3);
  });
});

describe("stylist tools", () => {
  it("streams text, shows only real active products, feeds tool output back, and stops tool use on the last round", async () => {
    holder.rounds = [toolRound("show_products", { slugs: ["mug", "hidden", "nope"] }, "Танд "), textRound("эдгээрийг санал болгоё.")];
    const catalog = await getActiveCatalog();
    const out: ChatEvent[] = [];
    await runStylist({ messages: msg("бэлэг"), catalog, userOrders: null, write: (e) => out.push(e) });

    expect(out.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toBe("Танд эдгээрийг санал болгоё.");
    const products = out.find((e) => e.type === "products") as Extract<ChatEvent, { type: "products" }>;
    expect(products.slugs).toEqual(["mug"]);
    expect(products.items[0]).toMatchObject({ slug: "mug", priceMnt: 35000, variantId: expect.any(Number) });

    const second = holder.bodies[1]!;
    const input = second.input as { type?: string; call_id?: string }[];
    expect(input.some((i) => i.type === "function_call" && i.call_id === "call_1")).toBe(true);
    expect(input.some((i) => i.type === "function_call_output" && i.call_id === "call_1")).toBe(true);
    expect(holder.bodies[0]).toMatchObject({ store: false, reasoning: { effort: "low" }, max_output_tokens: 2000, stream: true });
    // Enum of the strict tool = active slugs only.
    const tool = (holder.bodies[0]!.tools as { name: string; parameters: { properties: { slugs: { items: { enum: string[] } } } } }[])[0]!;
    expect(tool.parameters.properties.slugs.items.enum.sort()).toEqual(["mug", "vase"]);
  });

  it("caps tool rounds at 3", async () => {
    holder.rounds = [toolRound("show_products", { slugs: ["mug"] }), toolRound("show_products", { slugs: ["vase"] }), textRound("за")];
    const out: ChatEvent[] = [];
    await runStylist({ messages: msg(), catalog: await getActiveCatalog(), userOrders: null, write: (e) => out.push(e) });
    expect(holder.bodies).toHaveLength(3);
    expect(holder.bodies[2]!.tool_choice).toBe("none");
  });

  it("multi-variant products get no direct add; show_order only reveals the user's own orders", async () => {
    const catalog = await getActiveCatalog();
    const out: ChatEvent[] = [];
    await runTool({ name: "show_products", arguments: JSON.stringify({ slugs: ["vase"] }) }, catalog, null, (e) => out.push(e));
    expect((out[0] as Extract<ChatEvent, { type: "products" }>).items[0]!.variantId).toBeNull();

    const mine: ChatOrder[] = [{ number: "ORD-1001", id: 1001, status: "Илгээсэн", totalMnt: 40000, date: "2026-12-18", carrier: null, trackingNumber: null, items: ["Аяга"] }];
    const r1 = await runTool({ name: "show_order", arguments: JSON.stringify({ number: "ORD-2002" }) }, catalog, mine, (e) => out.push(e));
    expect(r1).toEqual({ error: "order not found" });
    const r2 = await runTool({ name: "show_order", arguments: JSON.stringify({ number: "ORD-1001" }) }, catalog, null, (e) => out.push(e));
    expect(r2).toEqual({ error: "order not found" }); // signed out: no orders at all
    await runTool({ name: "show_order", arguments: JSON.stringify({ number: "ORD-1001" }) }, catalog, mine, (e) => out.push(e));
    expect(out.at(-1)).toMatchObject({ type: "order", order: { number: "ORD-1001" } });
    expect(await runTool({ name: "create_order", arguments: "{}" }, catalog, mine, () => {})).toEqual({ error: "unknown tool" });
  });
});
