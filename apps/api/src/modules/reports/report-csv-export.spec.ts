import { describe, expect, it } from 'vitest';
import type { ReportMetadata } from '@ancastle/types';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import {
  REPORT_CSV_MAX_BYTES,
  REPORT_CSV_MAX_RECORDS,
  reportToCsv,
} from './report-csv-export.js';

const metadata: ReportMetadata = {
  generatedAt: '2026-12-14T12:00:00.000Z',
  timeZone: 'America/Jamaica',
  dateMode: 'PERIOD',
  period: { fromDate: '2026-12-01', toDate: '2026-12-14' },
  asOfDate: null,
  farmId: null,
  timeGrain: null,
  dimensions: ['CUSTOMER'],
  consistentSnapshot: true,
};

describe('reportToCsv', () => {
  it('includes explicit Jamaica period/currency metadata and preserves exact decimal text', () => {
    const csv = reportToCsv(
      'finance',
      {
        currency: 'JMD',
        summary: {
          invoicedRevenueJmd: '9007199254740993.27',
          netCashMovementJmd: '-12.30',
        },
        customers: [
          { customerId: 'customer-1', customerName: 'Farm, "North"' },
        ],
      },
      metadata,
    );

    expect(csv).toContain('"report_type"');
    expect(csv).toContain('"period_start"');
    expect(csv).toContain('"America/Jamaica"');
    expect(csv).toContain('"9007199254740993.27"');
    expect(csv).toContain('"-12.30"');
    expect(csv).toContain('"Farm, ""North"""');
    const header = csv.split('\r\n')[0]?.split(',');
    expect(header?.filter((column) => column === '"currency"')).toHaveLength(1);
  });

  it('neutralizes formula-leading text while leaving exact negative decimals unchanged', () => {
    const csv = reportToCsv(
      'inventory',
      {
        rows: [
          {
            item: { name: '  =HYPERLINK("https://bad")' },
            stockOnHand: '-1.250',
          },
        ],
      },
      { ...metadata, dateMode: 'CURRENT_STATE', period: null },
    );

    expect(csv).toContain("'  =HYPERLINK(");
    expect(csv).toContain('"-1.250"');
  });

  it('rejects datasets larger than the fixed record limit', () => {
    let caught: unknown;
    try {
      reportToCsv(
        'delivery',
        {
          costsByRun: Array.from(
            { length: REPORT_CSV_MAX_RECORDS + 1 },
            (_, id) => ({ id }),
          ),
        },
        metadata,
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(BusinessException);
    if (!(caught instanceof BusinessException))
      throw new Error('Expected export size rejection');
    expect(caught.code).toBe('REPORT_EXPORT_TOO_LARGE');
    expect(caught.getStatus()).toBe(413);
  });

  it('rejects a single row whose escaped UTF-8 output exceeds the byte limit', () => {
    let caught: unknown;
    try {
      reportToCsv(
        'sales',
        { customers: [{ customerName: 'x'.repeat(REPORT_CSV_MAX_BYTES) }] },
        metadata,
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(BusinessException);
    if (!(caught instanceof BusinessException))
      throw new Error('Expected byte-limit rejection');
    expect(caught.code).toBe('REPORT_EXPORT_TOO_LARGE');
    expect(caught.getStatus()).toBe(413);
  });
});
