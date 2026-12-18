import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { STORE_NAME } from "@/lib/constants";
import { isLegalSlug, LEGAL, LEGAL_SLUGS } from "@/lib/legal";
import { cn } from "@/lib/utils";

export function generateStaticParams() {
  return LEGAL_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/legal/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  if (!isLegalSlug(slug)) return {};
  const doc = LEGAL[slug];
  return {
    title: doc.title,
    description: doc.description,
    alternates: { canonical: `/legal/${slug}` },
    openGraph: {
      title: `${doc.title} · ${STORE_NAME}`,
      description: doc.description,
      url: `/legal/${slug}`,
      images: ["/opengraph-image"],
    },
  };
}

/** Highlights [unknowns] so they can't slip into production unnoticed. */
function Rich({ text }: { text: string }) {
  return text.split(/(\[[^\]]+\])/g).map((part, i) =>
    part.startsWith("[") ? (
      <mark
        key={i}
        className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
      >
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

export default function LegalPage({ params }: PageProps<"/legal/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
      <Suspense fallback={<LegalSkeleton />}>
        <LegalContent params={params} />
      </Suspense>
    </main>
  );
}

function LegalSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[220px_1fr]">
      <Skeleton className="h-10 w-full lg:h-32" />
      <div className="max-w-3xl space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

async function LegalContent({
  params,
}: Pick<PageProps<"/legal/[slug]">, "params">) {
  const { slug } = await params;
  if (!isLegalSlug(slug)) notFound();
  const doc = LEGAL[slug];

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[220px_1fr]">
      <nav
        aria-label="Эрх зүйн баримтууд"
        className="min-w-0 lg:sticky lg:top-24 lg:self-start"
      >
        <ul className="flex gap-2 overflow-x-auto text-sm lg:flex-col lg:gap-1">
          {LEGAL_SLUGS.map((s) => (
            <li key={s}>
              <Link
                href={`/legal/${s}`}
                aria-current={s === slug ? "page" : undefined}
                className={cn(
                  "block whitespace-nowrap rounded-md px-3 py-2 transition-colors hover:bg-muted",
                  s === slug
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {LEGAL[s].title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <article className="min-w-0 max-w-3xl">
        <h1 className="text-3xl sm:text-4xl">{doc.title}</h1>
        <p className="mt-3 text-muted-foreground">{doc.description}</p>
        <div
          role="note"
          className="mt-6 rounded-lg border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <strong>Ноорог — хуульчаар хянуулах.</strong> Энэ бичвэрийг Монгол
          Улсын хууль тогтоомжид нийцүүлэн бэлтгэсэн ноорог. Тодруулах
          шаардлагатай хэсгийг{" "}
          <mark className="rounded bg-amber-100 px-1 dark:bg-amber-900">
            [хаалтанд]
          </mark>{" "}
          тэмдэглэсэн. Хүчин төгөлдөр болох огноо:{" "}
          <mark className="rounded bg-amber-100 px-1 dark:bg-amber-900">
            [огноо]
          </mark>
        </div>

        <div className="mt-10 space-y-9">
          {doc.sections.map((s) => (
            <section key={s.h} className="space-y-3">
              <h2 className="text-xl">{s.h}</h2>
              {s.p?.map((t, i) => (
                <p key={i} className="leading-7 text-foreground/90">
                  <Rich text={t} />
                </p>
              ))}
              {s.list ? (
                <ul className="list-disc space-y-2 pl-5 leading-7 text-foreground/90 marker:text-muted-foreground">
                  {s.list.map((t, i) => (
                    <li key={i}>
                      <Rich text={t} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      </article>
    </div>
  );
}
