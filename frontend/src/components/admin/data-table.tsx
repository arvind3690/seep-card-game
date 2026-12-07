'use client';

import { createColumnHelper, tableFeatures, useTable, type RowData } from '@tanstack/react-table';
import { useMemo, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const features = tableFeatures({});

export interface Column<T extends RowData> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

/** Dense admin table (TanStack Table v9, headless; server-side filtering and paging). */
export function DataTable<T extends RowData>({
  data,
  columns,
  rowId,
  onRowClick,
  empty = 'Nothing here.',
  loading = false,
}: {
  data: T[];
  columns: Column<T>[];
  rowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: string;
  loading?: boolean;
}) {
  const helper = useMemo(() => createColumnHelper<typeof features, T>(), []);
  const defs = useMemo(
    () =>
      helper.columns(
        columns.map((c) =>
          helper.display({ id: c.id, header: c.header, cell: ({ row }) => c.cell(row.original) }),
        ),
      ),
    [helper, columns],
  );
  const table = useTable({ features, columns: defs, data, getRowId: (row) => rowId(row) });
  const classOf = (id: string): string | undefined => columns.find((c) => c.id === id)?.className;
  return (
    <div className="overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full text-left text-xs">
        <thead className="bg-white/5 text-[11px] tracking-wide text-foreground/60 uppercase">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  className={cn('px-3 py-2 font-semibold', classOf(header.column.id))}
                >
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              className={cn(
                'border-t border-white/5',
                onRowClick && 'cursor-pointer hover:bg-gold/5',
              )}
            >
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className={cn('px-3 py-2 align-middle', classOf(cell.column.id))}>
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {data.length === 0 && (
        <p className="p-6 text-center text-sm text-foreground/50">{loading ? 'Loading…' : empty}</p>
      )}
    </div>
  );
}

export function Pager({
  total,
  limit,
  offset,
  onChange,
}: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center justify-end gap-2 text-xs text-foreground/70">
      <span>
        {total.toLocaleString()} total · page {page}/{pages}
      </span>
      <button
        type="button"
        className="rounded border border-white/10 px-2 py-1 disabled:opacity-40"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - limit))}
      >
        Prev
      </button>
      <button
        type="button"
        className="rounded border border-white/10 px-2 py-1 disabled:opacity-40"
        disabled={offset + limit >= total}
        onClick={() => onChange(offset + limit)}
      >
        Next
      </button>
    </div>
  );
}
