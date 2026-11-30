import writeXlsxFile, { type Row, type SheetData } from 'write-excel-file/browser';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(headers: string[], rows: (string | number | null | undefined)[][], filename: string): void {
  const lines = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportToExcel(
  headers: string[],
  rows: (string | number | null | undefined)[][],
  filename: string,
): Promise<void> {
  const headerRow: Row = headers.map((h) => ({
    value: h,
    fontWeight: 'bold',
  }));

  const dataRows: Row[] = rows.map((row) =>
    row.map((cell) => {
      if (typeof cell === 'number' && Number.isFinite(cell)) {
        return { type: Number, value: cell };
      }
      return { type: String, value: String(cell ?? '') };
    }),
  );

  const sheetData: SheetData = [headerRow, ...dataRows];
  await writeXlsxFile(sheetData).toFile(`${filename}.xlsx`);
}
