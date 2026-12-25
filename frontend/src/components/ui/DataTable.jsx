import { cn } from '../../utils/formatters';
import { EmptyState } from './EmptyState';
import { TableSkeleton } from './LoadingState';

export function DataTable({
  columns = [],
  data = [],
  keyField = 'id',
  selectedId,
  onRowClick,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'Adjust your filters or add a new record to get started.',
  emptyAction,
  tableClassName = 'min-w-[660px]',
  className,
}) {
  if (loading) {
    return <TableSkeleton rows={5} columns={columns.length || 5} />;
  }

  if (!data || data.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <table className={cn('w-full border-collapse text-left', tableClassName)}>
        <thead>
          <tr className="border-b border-border bg-[#FAFBFD]">
            {columns.map((col, colIdx) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'px-3 py-3 text-xs font-medium leading-4 text-ink-secondary whitespace-nowrap',
                  colIdx === 0 ? 'pl-5' : '',
                  colIdx === columns.length - 1 ? 'pr-5' : '',
                  col.align === 'right' ? 'text-right' : 'text-left',
                  col.headerClassName
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-surface">
          {data.map((row, rowIndex) => {
            const rowKey = row[keyField] ?? rowIndex;
            const isSelected = selectedId !== undefined && selectedId === rowKey;
            const isClickable = typeof onRowClick === 'function';

            return (
              <tr
                key={rowKey}
                onClick={isClickable ? () => onRowClick(row) : undefined}
                tabIndex={isClickable ? 0 : undefined}
                onKeyDown={
                  isClickable
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                className={cn(
                  'transition-colors duration-150 ease-fintech',
                  isSelected ? 'bg-brand-subtle/60' : 'hover:bg-[#FAFBFD]',
                  isClickable
                    ? 'cursor-pointer focus:outline-none focus-visible:bg-brand-subtle/50'
                    : ''
                )}
              >
                {columns.map((col, colIdx) => (
                  <td
                    key={col.key}
                    className={cn(
                      'px-3 py-3.5 text-sm leading-5 text-ink-primary align-middle',
                      colIdx === 0 ? 'pl-5' : '',
                      colIdx === columns.length - 1 ? 'pr-5' : '',
                      col.align === 'right' ? 'text-right tabular-nums' : 'text-left',
                      col.cellClassName
                    )}
                  >
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
