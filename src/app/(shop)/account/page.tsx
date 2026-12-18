import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteAccount } from "@/components/account/delete-account";
import { OrderRow } from "@/components/account/order-row";
import { ProfileForm } from "@/components/account/profile-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/guards";
import { lastAddress, listOrders } from "@/server/account";

export const metadata: Metadata = { title: "Миний бүртгэл", robots: { index: false } };

export default function AccountPage() {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <AccountContent />
    </Suspense>
  );
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-card p-6 ring-1 ring-border">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-sans text-sm font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

async function AccountContent() {
  const user = await requireUser("/account");
  const [recent, address] = await Promise.all([listOrders(user.id, 2), lastAddress(user.id)]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl italic sm:text-4xl">Сайн байна уу, {user.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
      </header>

      <Card title="Профайл">
        <ProfileForm name={user.name} email={user.email} />
      </Card>

      <Card
        title="Сүүлийн захиалгууд"
        action={
          <Link href="/account/orders" className="text-sm text-muted-foreground hover:text-foreground">
            Бүгдийг харах
          </Link>
        }
      >
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Одоогоор захиалга алга.{" "}
            <Link href="/products" className="underline">
              Дэлгүүр үзэх
            </Link>
          </p>
        ) : (
          <ul className="-my-4 divide-y">
            {recent.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Сүүлд ашигласан хаяг">
          {address ? (
            <p className="text-sm text-muted-foreground">
              {address.name}, {address.phone}
              <br />
              {address.district}, {address.khoroo}
              <br />
              {address.detail}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Анхны захиалгаа хийхэд хаяг энд харагдана.</p>
          )}
        </Card>
        <Card title="AI stylist-тай ярилцсан түүх">
          <div className="flex items-start gap-3 text-sm text-muted-foreground">
            <MessageCircle className="mt-0.5 size-4 shrink-0" />
            <p>Чатыг хадгалдаггүй тул энд түүх харагдахгүй. Stylist-тай баруун доод буланд байгаа товчоор ярилцаарай.</p>
          </div>
        </Card>
      </div>

      <Card title="Бүртгэл устгах">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-prose text-sm text-muted-foreground">
            Бүртгэл, сагс, хүслийн жагсаалт, сэтгэгдлүүд тань бүрмөсөн устна. Захиалгын түүх нэргүйгээр хадгалагдана.
          </p>
          <DeleteAccount email={user.email} />
        </div>
      </Card>
    </div>
  );
}

function AccountSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-36 rounded-2xl" />
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  );
}
