import { getUploadAuthParams } from "@imagekit/next/server";
import { connection } from "next/server";
import { AuthError, requireAdminApi } from "@/lib/auth/guards";
import { env } from "@/lib/env";

/** Signed upload parameters for the admin product editor. Admin only. */
export async function GET() {
  await connection();
  try {
    await requireAdminApi();
  } catch (e) {
    if (e instanceof AuthError) return new Response(e.message, { status: e.status });
    throw e;
  }
  const { IMAGEKIT_PRIVATE_KEY: privateKey, NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: publicKey } = env();
  if (!privateKey || !publicKey) return Response.json({ error: "ImageKit тохируулаагүй байна" }, { status: 503 });
  // Short-lived (10 min) signature, one per upload.
  const params = getUploadAuthParams({ privateKey, publicKey, expire: Math.floor(Date.now() / 1000) + 600 });
  return Response.json({ ...params, publicKey }, { headers: { "Cache-Control": "no-store" } });
}
