import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Бүртгүүлэх", robots: { index: false } };

export default function SignUpPage() {
  return (
    <AuthShell title="Бүртгэл үүсгэх" subtitle="Захиалга, хүслийн жагсаалтаа нэг дор хадгална.">
      <Suspense>
        <SignUpForm />
      </Suspense>
    </AuthShell>
  );
}
