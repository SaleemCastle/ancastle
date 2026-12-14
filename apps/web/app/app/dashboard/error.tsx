'use client';

export default function DashboardError({
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    return (
        <main className="mx-auto max-w-xl space-y-4 p-6">
            <h1 className="text-2xl font-semibold">Dashboard unavailable</h1>
            <p className="text-sm text-muted-foreground">
                The dashboard could not load. Try again in a moment.
            </p>
            <button
                type="button"
                onClick={reset}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
                Try again
            </button>
        </main>
    );
}
