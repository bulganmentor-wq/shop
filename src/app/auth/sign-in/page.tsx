import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignInForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Нэвтрэх", robots: { index: false } };

export default function SignInPage() {
  return (
    <AuthShell title="Тавтай морил" subtitle="Бүртгэлдээ нэвтэрч захиалгаа үргэлжлүүлнэ үү.">
      <Suspense>
        <SignInForm />
      </Suspense>
    </AuthShell>
  );
}
