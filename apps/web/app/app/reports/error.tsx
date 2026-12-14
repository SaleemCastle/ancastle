'use client';

export default function ReportsError({ reset }: { reset: () => void }) {
    return (
        <main className="mx-auto max-w-2xl space-y-3 p-6" role="alert">
            <h1 className="text-xl font-semibold">Reports are temporarily unavailable</h1>
            <p className="text-sm text-muted-foreground">
                The report could not be loaded. Try again in a moment.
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
