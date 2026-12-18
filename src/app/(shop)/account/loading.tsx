import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-6 py-12 md:grid-cols-[220px_1fr]">
      <div className="hidden space-y-3 md:block">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-9 rounded-full" />
        ))}
      </div>
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    </div>
  );
}
