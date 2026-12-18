import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Нууц үг сэргээх", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Нууц үг сэргээх" subtitle="Имэйл рүү тань 6 оронтой код илгээнэ.">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
