export default function DashboardLoading() {
    return (
        <main className="mx-auto w-full max-w-7xl space-y-8 p-4 sm:p-6 lg:p-8" aria-busy="true">
            <p role="status" className="text-sm text-muted-foreground">
                Loading your dashboard…
            </p>
            <div className="h-40 animate-pulse rounded-3xl bg-muted" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 8 }, (_, index) => (
                    <div key={index} className="h-36 animate-pulse rounded-2xl bg-muted" />
                ))}
            </div>
        </main>
    );
}
