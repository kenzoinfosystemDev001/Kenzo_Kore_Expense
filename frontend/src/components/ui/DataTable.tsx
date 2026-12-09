import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronsUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from './utils';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Provide to make the column sortable */
  sortValue?: (row: T) => string | number;
  align?: 'left' | 'right' | 'center';
  /** Hide below a breakpoint to keep small screens readable */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  headerClassName?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Rows per page; pagination is hidden when everything fits */
  pageSize?: number;
  pageSizeOptions?: number[];
  initialSort?: { key: string; direction: 'asc' | 'desc' };
  onRowClick?: (row: T) => void;
  /** Shown instead of the table body when there are no rows */
  empty?: React.ReactNode;
  caption?: string;
  className?: string;
}

const hideClass = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' };
const alignClass = { left: 'text-left', right: 'text-right', center: 'text-center' };

/** Sortable, paginated table used for every list in the product. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pageSize: initialPageSize = 10,
  pageSizeOptions = [10, 25, 50],
  initialSort,
  onRowClick,
  empty,
  caption,
  className,
}: DataTableProps<T>) {
  const [sort, setSort] = useState(initialSort || null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find(c => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = col.sortValue!(a);
      const vb = col.sortValue!(b);
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [rows, columns, sort]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  // Stay in range when filters shrink the data set
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const start = (page - 1) * pageSize;
  const visible = sorted.slice(start, start + pageSize);

  const toggleSort = (key: string) => {
    setPage(1);
    setSort(prev =>
      prev?.key === key ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' },
    );
  };

  // Phones: each row becomes a stacked card instead of a wide table
  const primaryIdx = Math.max(0, columns.findIndex(c => c.key !== 'rank'));
  const primaryCol = columns[primaryIdx];
  const actionCol = columns.find(c => c.key === 'actions');
  const detailCols = columns.filter(
    c => c !== primaryCol && c !== actionCol && (!c.hideBelow || c.hideBelow === 'sm'),
  );
  const sortableCols = columns.filter(c => c.sortValue);

  return (
    <div className={cn('relative w-full', className)}>
      <div className="sm:hidden">
        {sortableCols.length > 0 && visible.length > 1 && (
          <div className="flex items-center justify-end gap-2 border-b border-line bg-slate-50/80 px-4 py-2 text-xs text-muted">
            <label htmlFor={`sort-${caption || 'table'}`}>Sort by</label>
            <select
              id={`sort-${caption || 'table'}`}
              value={sort ? `${sort.key}:${sort.direction}` : ''}
              onChange={e => {
                const [key, direction] = e.target.value.split(':');
                setPage(1);
                setSort(key ? { key, direction: direction as 'asc' | 'desc' } : null);
              }}
              className="h-7 rounded-md border border-line bg-white px-1.5 text-xs text-ink cursor-pointer"
            >
              {!sort && <option value="">Default</option>}
              {sortableCols.flatMap(c => {
                const label = typeof c.header === 'string' ? c.header : c.key;
                return [
                  <option key={`${c.key}:asc`} value={`${c.key}:asc`}>{label} (ascending)</option>,
                  <option key={`${c.key}:desc`} value={`${c.key}:desc`}>{label} (descending)</option>,
                ];
              })}
            </select>
          </div>
        )}
        {visible.length === 0 ? (
          empty
        ) : (
          <ul className="divide-y divide-line">
            {visible.map(row => (
              <li
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn('bg-white px-4 py-3', onRowClick && 'cursor-pointer active:bg-slate-50')}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 text-sm">{primaryCol.cell(row)}</div>
                  {actionCol && <div className="shrink-0 -mr-1">{actionCol.cell(row)}</div>}
                </div>
                {detailCols.length > 0 && (
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    {detailCols.map(col => (
                      <div key={col.key} className="min-w-0">
                        {typeof col.header === 'string' && <dt className="text-2xs text-muted">{col.header}</dt>}
                        <dd className="text-sm text-ink truncate text-left [&_*]:!text-left [&_*]:!justify-start [&_*]:!items-start">{col.cell(row)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-line bg-slate-50/80">
              {columns.map(col => {
                const active = sort?.key === col.key;
                const ariaSort = active ? (sort!.direction === 'asc' ? 'ascending' : 'descending') : undefined;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={col.sortValue ? ariaSort || 'none' : undefined}
                    className={cn(
                      'px-3 first:pl-4 last:pr-4 py-2.5 text-2xs font-semibold uppercase tracking-wide text-muted whitespace-nowrap',
                      alignClass[col.align || 'left'],
                      col.hideBelow && hideClass[col.hideBelow],
                      col.headerClassName,
                    )}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={cn(
                          'inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink cursor-pointer rounded-sm',
                          active && 'text-ink',
                          col.align === 'right' && 'flex-row-reverse',
                        )}
                      >
                        {col.header}
                        {active ? (
                          sort!.direction === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                        ) : (
                          <ChevronsUpDown className="w-3 h-3 opacity-50" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>{empty}</td>
              </tr>
            ) : (
              visible.map(row => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn('bg-white transition-colors', onRowClick && 'cursor-pointer hover:bg-slate-50')}
                >
                  {columns.map(col => (
                    <td
                      key={col.key}
                      className={cn(
                        'px-3 first:pl-4 last:pr-4 py-3 align-middle text-ink',
                        alignClass[col.align || 'left'],
                        col.hideBelow && hideClass[col.hideBelow],
                        col.className,
                      )}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {sorted.length > pageSizeOptions[0] && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-line text-xs text-muted">
          <div className="flex items-center gap-2">
            <span>Rows per page</span>
            <select
              value={pageSize}
              onChange={e => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded-md border border-line bg-white px-1.5 text-xs text-ink cursor-pointer"
              aria-label="Rows per page"
            >
              {pageSizeOptions.map(n => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <span className="tabular">
              {start + 1}–{Math.min(start + pageSize, sorted.length)} of {sorted.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-line bg-white text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="tabular px-1">
                Page {page} of {pageCount}
              </span>
              <button
                type="button"
                onClick={() => setPage(p => Math.min(pageCount, p + 1))}
                disabled={page === pageCount}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-line bg-white text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
