/** Better Auth error codes → Mongolian messages. Falls back to a generic text. */
const MESSAGES: Record<string, string> = {
  COOKIE_BLOCKED:
    "Нэвтэрсэн боловч энэ хөтөч нэвтрэлтийн cookie-г хадгалсангүй. Chrome эсвэл Firefox хөтчөөр http://localhost:3000 хаягийг нээнэ үү (Safari localhost дээр cookie хадгалдаггүй).",
  INVALID_EMAIL_OR_PASSWORD: "Имэйл эсвэл нууц үг буруу байна.",
  INVALID_EMAIL: "Имэйл хаяг буруу байна.",
  INVALID_PASSWORD: "Нууц үг буруу байна.",
  USER_ALREADY_EXISTS: "Энэ имэйлээр бүртгэл аль хэдийн үүссэн байна.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Энэ имэйлээр бүртгэл аль хэдийн үүссэн байна.",
  PASSWORD_TOO_SHORT: "Нууц үг хамгийн багадаа 8 тэмдэгт байна.",
  PASSWORD_TOO_LONG: "Нууц үг хэт урт байна.",
  EMAIL_NOT_VERIFIED: "Имэйлээ баталгаажуулна уу.",
  INVALID_OTP: "Код буруу байна.",
  OTP_EXPIRED: "Кодын хугацаа дууссан. Шинэ код авна уу.",
  TOO_MANY_ATTEMPTS: "Хэт олон оролдлого хийлээ. Түр хүлээгээд дахин оролдоно уу.",
  USER_NOT_FOUND: "Ийм хэрэглэгч олдсонгүй.",
};

export function authErrorMessage(err: unknown): string {
  const e = err as { code?: string; error?: { code?: string; message?: string }; message?: string } | null;
  const code = e?.error?.code ?? e?.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  if ((e as { status?: number } | null)?.status === 429) return MESSAGES.TOO_MANY_ATTEMPTS;
  return "Алдаа гарлаа. Дахин оролдоно уу.";
}

/** authClient calls may either throw or resolve to `{ error }`; normalise to a throw. */
export async function unwrap<T>(p: Promise<T>): Promise<T> {
  const res = await p;
  const maybe = res as { error?: unknown } | null;
  if (maybe && typeof maybe === "object" && "error" in maybe && maybe.error) throw maybe.error;
  return res;
}
