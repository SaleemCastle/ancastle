import { HttpStatus } from '@nestjs/common';
import type { ReportMetadata } from '@ancastle/types';
import { BusinessException } from '../../common/exceptions/business.exception.js';

export const REPORT_CSV_MAX_RECORDS = 1_000;
export const REPORT_CSV_MAX_BYTES = 2_000_000;

type CsvValue = string | number | boolean | null | undefined;
type CsvRecord = {
  section: string;
  recordId: string;
  fields: Record<string, CsvValue>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function flatten(
  value: unknown,
  prefix = '',
  target: Record<string, CsvValue> = {},
) {
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      flatten(child, prefix ? `${prefix}.${key}` : key, target);
    }
  } else if (Array.isArray(value)) {
    target[prefix] = JSON.stringify(value);
  } else if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    if (prefix) target[prefix] = value;
  } else if (typeof value === 'bigint') {
    target[prefix] = value.toString();
  } else {
    target[prefix] = JSON.stringify(value) ?? '';
  }
  return target;
}

function identifier(fields: Record<string, CsvValue>): string {
  for (const key of [
    'id',
    'item.id',
    'customerId',
    'productId',
    'inventoryItemId',
    'flockId',
    'farmId',
    'deliveryRunId',
  ]) {
    const value = fields[key];
    if (typeof value === 'string') return value;
  }
  return '';
}

function reportRecords(report: Record<string, unknown>): CsvRecord[] {
  const records: CsvRecord[] = [];
  for (const [section, value] of Object.entries(report)) {
    if (section === 'currency') {
      continue;
    } else if (section === 'summary' && isRecord(value)) {
      records.push({ section, recordId: '', fields: flatten(value) });
    } else if (Array.isArray(value)) {
      for (const row of value) {
        if (isRecord(row)) {
          const fields = flatten(row);
          records.push({ section, recordId: identifier(fields), fields });
        }
      }
    } else if (isRecord(value)) {
      const fields = flatten(value);
      records.push({ section, recordId: identifier(fields), fields });
    } else if (value !== undefined) {
      records.push({
        section: 'report',
        recordId: '',
        fields: { [section]: value as CsvValue },
      });
    }
    if (records.length > REPORT_CSV_MAX_RECORDS) {
      throw new BusinessException(
        'REPORT_EXPORT_TOO_LARGE',
        'The filtered report is too large to export. Narrow its filters and try again.',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
  }
  return records;
}

const numericText = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;

function protectSpreadsheetFormula(value: string): string {
  const firstNonSpace = value.trimStart();
  const formulaPrefix =
    /^[=+@]/.test(firstNonSpace) ||
    (firstNonSpace.startsWith('-') && !numericText.test(firstNonSpace));
  return formulaPrefix ? `'${value}` : value;
}

function csvCell(value: CsvValue): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${protectSpreadsheetFormula(text).replaceAll('"', '""')}"`;
}

function tooLarge(): never {
  throw new BusinessException(
    'REPORT_EXPORT_TOO_LARGE',
    'The filtered report is too large to export. Narrow its filters and try again.',
    HttpStatus.PAYLOAD_TOO_LARGE,
  );
}

export function reportToCsv(
  reportType: string,
  reportValue: unknown,
  metadata: ReportMetadata,
): string {
  if (!isRecord(reportValue)) {
    throw new BusinessException(
      'REPORT_EXPORT_UNAVAILABLE',
      'The report could not be exported.',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  const records = reportRecords(reportValue);
  const header = [
    'report_type',
    'generated_at',
    'time_zone',
    'date_mode',
    'period_start',
    'period_end',
    'as_of_date',
    'farm_id',
    'currency',
    'section',
    'record_id',
    ...Array.from(
      new Set(records.flatMap((record) => Object.keys(record.fields))),
    ).sort(),
  ];
  const report = reportValue;
  const metadataValues = [
    reportType,
    metadata.generatedAt,
    metadata.timeZone,
    metadata.dateMode,
    metadata.period?.fromDate ?? '',
    metadata.period?.toDate ?? '',
    metadata.asOfDate ?? '',
    metadata.farmId ?? '',
    typeof report.currency === 'string' ? report.currency : '',
  ];
  const headerLine = header.map((cell) => csvCell(cell)).join(',');
  const lines = [headerLine];
  let byteLength = Buffer.byteLength(`${headerLine}\r\n`, 'utf8');

  for (const record of records) {
    const row = [
      ...metadataValues,
      record.section,
      record.recordId,
      ...header.slice(11).map((key) => record.fields[key]),
    ];
    const line = row.map((cell) => csvCell(cell)).join(',');
    lines.push(line);
    byteLength += Buffer.byteLength(`${line}\r\n`, 'utf8');
    if (byteLength > REPORT_CSV_MAX_BYTES) tooLarge();
  }

  return `${lines.join('\r\n')}\r\n`;
}
