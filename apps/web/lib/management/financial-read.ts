import 'server-only';

import { unstable_rethrow } from 'next/navigation';
import { AuthUnavailableError } from '@/lib/auth/errors';
import { ManagementApiError } from '@/lib/management/api';

export async function readFinancialPage<T>(
    load: () => Promise<T>,
): Promise<{ data: T } | { error: string; retry: boolean }> {
    try {
        return { data: await load() } as const;
    } catch (error) {
        unstable_rethrow(error);
        if (error instanceof ManagementApiError)
            return {
                error: error.message,
                retry: error.code !== 'FORBIDDEN' && error.status !== 404,
            } as const;
        if (error instanceof AuthUnavailableError)
            return {
                error: 'Financial data is temporarily unavailable. Try loading this page again.',
                retry: true,
            } as const;
        throw error;
    }
}
