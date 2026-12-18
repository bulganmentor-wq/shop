import { beforeEach, describe, expect, it, vi } from "vitest";

// next/navigation's redirect/notFound throw in Next; mimic that.
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const session = vi.fn();
vi.mock("@/lib/auth/server", () => ({ auth: { getSession: () => session() } }));

let roleRow: { role: string | null; name: string | null } | undefined;
vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (roleRow ? [roleRow] : []) }) }) }),
  },
}));

const guards = await import("@/lib/auth/guards");

const signedIn = (id = "u1") => session.mockResolvedValue({ data: { user: { id, email: `${id}@x.mn`, name: id } } });

describe("auth guards", () => {
  beforeEach(() => {
    session.mockReset();
    roleRow = { role: "user", name: "Test" };
  });

  it("requireUser redirects signed-out visitors to sign-in with ?next=", async () => {
    session.mockResolvedValue({ data: null });
    await expect(guards.requireUser("/checkout")).rejects.toMatchObject({ url: "/auth/sign-in?next=%2Fcheckout" });
  });

  it("requireAdmin: signed-out → sign-in", async () => {
    session.mockResolvedValue({ data: null });
    await expect(guards.requireAdmin()).rejects.toMatchObject({ url: "/auth/sign-in?next=%2Fadmin" });
  });

  it("requireAdmin: signed-in non-admin → 404", async () => {
    signedIn();
    await expect(guards.requireAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("requireAdmin: role read from DB, not the session payload", async () => {
    session.mockResolvedValue({ data: { user: { id: "u1", email: "a@x.mn", role: "admin" } } });
    roleRow = { role: "user", name: null };
    await expect(guards.requireAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("requireAdmin: admin passes", async () => {
    signedIn("boss");
    roleRow = { role: "admin", name: "Boss" };
    await expect(guards.requireAdmin()).resolves.toMatchObject({ id: "boss", isAdmin: true });
  });

  it("deleted account with a lingering session is treated as signed out", async () => {
    signedIn();
    roleRow = undefined;
    await expect(guards.getSessionUser()).resolves.toBeNull();
  });

  it("auth service failure is treated as signed out, not as a crash", async () => {
    session.mockRejectedValue(new Error("network"));
    await expect(guards.getSessionUser()).resolves.toBeNull();
  });

  it("API variants throw 401 / 403 instead of redirecting", async () => {
    session.mockResolvedValue({ data: null });
    await expect(guards.requireUserApi()).rejects.toMatchObject({ status: 401 });
    signedIn();
    await expect(guards.requireAdminApi()).rejects.toMatchObject({ status: 403 });
  });
});
