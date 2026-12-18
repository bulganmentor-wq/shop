"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { authClient } from "@/lib/auth/client";
import { safeNext } from "@/lib/auth/redirect";
import { authErrorMessage, unwrap } from "./auth-errors";

const MIN_PASSWORD = 8;

function useNext() {
  return safeNext(useSearchParams().get("next"));
}

function Field({ label, ...props }: React.ComponentProps<typeof Input> & { label: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={props.id}>{label}</Label>
      <Input className="h-11 rounded-xl" {...props} />
    </div>
  );
}

function Submit({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" disabled={busy} className="h-11 w-full rounded-full">
      {busy ? "Түр хүлээнэ үү…" : children}
    </Button>
  );
}

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function GoogleButton({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      disabled={busy}
      className="h-11 w-full rounded-full"
      onClick={async () => {
        setBusy(true);
        try {
          await unwrap(
            authClient.signIn.social({ provider: "google", callbackURL: new URL(next, window.location.origin).toString() }),
          );
        } catch (err) {
          toast.error(authErrorMessage(err));
          setBusy(false);
        }
      }}
    >
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
      </svg>
      Google-ээр үргэлжлүүлэх
    </Button>
  );
}

function Divider() {
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
      <Separator className="flex-1" />
      эсвэл имэйлээр
      <Separator className="flex-1" />
    </div>
  );
}

/**
 * Neon Auth stores `__Secure-` cookies. Some embedded browsers (e.g. an editor's
 * preview pane on http://localhost) silently drop them: sign-in "succeeds" but
 * no session exists. Detect that instead of bouncing back to this page forever.
 */
async function ensureSession() {
  const res = await authClient.getSession().catch(() => null);
  if (!res?.data?.session) {
    throw { code: "COOKIE_BLOCKED" };
  }
}

export function SignInForm() {
  const router = useRouter();
  const next = useNext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await unwrap(authClient.signIn.email({ email: String(f.get("email")), password: String(f.get("password")) }));
      await ensureSession();
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <GoogleButton next={next} />
      <Divider />
      <form method="post" onSubmit={onSubmit} className="grid gap-4">
        <Field id="email" name="email" type="email" label="Имэйл" autoComplete="email" required />
        <Field id="password" name="password" type="password" label="Нууц үг" autoComplete="current-password" required />
        <div className="-mt-1 text-right text-sm">
          <Link href="/auth/forgot-password" className="text-muted-foreground underline-offset-4 hover:underline">
            Нууц үгээ мартсан уу?
          </Link>
        </div>
        <ErrorText message={error} />
        <Submit busy={busy}>Нэвтрэх</Submit>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Бүртгэлгүй юу?{" "}
        <Link href={`/auth/sign-up?next=${encodeURIComponent(next)}`} className="text-foreground underline underline-offset-4">
          Бүртгүүлэх
        </Link>
      </p>
    </>
  );
}

export function SignUpForm() {
  const router = useRouter();
  const next = useNext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password.length < MIN_PASSWORD) return setError(`Нууц үг хамгийн багадаа ${MIN_PASSWORD} тэмдэгт байна.`);
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        authClient.signUp.email({ name: String(f.get("name")).trim(), email: String(f.get("email")).trim(), password }),
      );
      await ensureSession();
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <GoogleButton next={next} />
      <Divider />
      <form method="post" onSubmit={onSubmit} className="grid gap-4">
        <Field id="name" name="name" label="Нэр" autoComplete="name" required maxLength={80} />
        <Field id="email" name="email" type="email" label="Имэйл" autoComplete="email" required />
        <Field
          id="password"
          name="password"
          type="password"
          label="Нууц үг (8+ тэмдэгт)"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          required
        />
        <ErrorText message={error} />
        <Submit busy={busy}>Бүртгүүлэх</Submit>
        <p className="text-xs text-muted-foreground">
          Бүртгүүлснээр та{" "}
          <Link href="/legal/terms" className="underline">
            үйлчилгээний нөхцөл
          </Link>{" "}
          болон{" "}
          <Link href="/legal/privacy" className="underline">
            нууцлалын бодлого
          </Link>
          -ыг зөвшөөрч байна.
        </p>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Бүртгэлтэй юу?{" "}
        <Link href={`/auth/sign-in?next=${encodeURIComponent(next)}`} className="text-foreground underline underline-offset-4">
          Нэвтрэх
        </Link>
      </p>
    </>
  );
}

/** Email OTP password reset: 1) request a code, 2) code + new password. */
export function ForgotPasswordForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true);
    setError(null);
    try {
      await unwrap(authClient.emailOtp.requestPasswordReset({ email: value }));
      setEmail(value);
      setStep("reset");
      toast.success("Хэрэв энэ имэйлээр бүртгэл байгаа бол 6 оронтой код илгээлээ.");
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function reset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password.length < MIN_PASSWORD) return setError(`Нууц үг хамгийн багадаа ${MIN_PASSWORD} тэмдэгт байна.`);
    setBusy(true);
    setError(null);
    try {
      await unwrap(authClient.emailOtp.resetPassword({ email, otp: String(f.get("otp")).trim(), password }));
      toast.success("Нууц үг шинэчлэгдлээ. Шинэ нууц үгээрээ нэвтэрнэ үү.");
      router.replace("/auth/sign-in");
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
    }
  }

  if (step === "email") {
    return (
      <form method="post" onSubmit={requestCode} className="grid gap-4">
        <Field id="email" name="email" type="email" label="Имэйл" autoComplete="email" required />
        <ErrorText message={error} />
        <Submit busy={busy}>Код авах</Submit>
        <Link href="/auth/sign-in" className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
          Нэвтрэх рүү буцах
        </Link>
      </form>
    );
  }

  return (
    <form method="post" onSubmit={reset} className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        <span className="text-foreground">{email}</span> хаяг руу илгээсэн кодыг оруулна уу.
      </p>
      <Field
        id="otp"
        name="otp"
        label="Баталгаажуулах код"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
      />
      <Field
        id="password"
        name="password"
        type="password"
        label="Шинэ нууц үг (8+ тэмдэгт)"
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        required
      />
      <ErrorText message={error} />
      <Submit busy={busy}>Нууц үг шинэчлэх</Submit>
      <button
        type="button"
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        onClick={() => {
          setStep("email");
          setError(null);
        }}
      >
        Өөр имэйл ашиглах
      </button>
    </form>
  );
}
