import {
  flexRender, getCoreRowModel, getSortedRowModel, useReactTable, type ColumnDef, type OnChangeFn, type RowSelectionState,
  type SortingState, type VisibilityState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ChevronsUpDown, Columns3 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "./cn";
import { Menu, MenuCheckbox, MenuLabel } from "./overlay";
import { Button, Checkbox } from "./primitives";

export type DataTableProps<T> = {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  getRowId: (row: T) => string;
  caption: string;                         // read by screen readers; describes what the table lists
  sorting?: SortingState;                  // pass with onSortingChange for server-side sorting
  onSortingChange?: OnChangeFn<SortingState>;
  rowSelection?: RowSelectionState;        // pass to enable row selection (checkbox column)
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  initialHidden?: string[];
  toolbar?: ReactNode;
  maxHeight?: number;                      // px; rows beyond the viewport are virtualised
  rowHeight?: number;
  isFetching?: boolean;
  empty?: ReactNode;
  activeRowId?: string | null;
};

const VIRTUALIZE_AFTER = 60;

export function DataTable<T>({
  data, columns, getRowId, caption, sorting, onSortingChange, rowSelection, onRowSelectionChange, initialHidden = [],
  toolbar, maxHeight = 640, rowHeight = 40, isFetching, empty, activeRowId,
}: DataTableProps<T>) {
  const [localSorting, setLocalSorting] = useState<SortingState>([]);
  const [visibility, setVisibility] = useState<VisibilityState>(Object.fromEntries(initialHidden.map((c) => [c, false])));
  const serverSort = sorting !== undefined;
  const selectable = rowSelection !== undefined;

  const selectCol: ColumnDef<T, unknown> = {
    id: "_select", size: 36, enableResizing: false, enableSorting: false, enableHiding: false,
    header: ({ table }) => (
      <Checkbox aria-label="Select all rows on this page" checked={table.getIsAllRowsSelected()}
        onChange={table.getToggleAllRowsSelectedHandler()} />
    ),
    cell: ({ row }) => (
      <Checkbox aria-label={`Select row ${row.id}`} checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
    ),
  };

  const table = useReactTable({
    data, columns: selectable ? [selectCol, ...columns] : columns, getRowId,
    state: { sorting: serverSort ? sorting : localSorting, columnVisibility: visibility, ...(selectable ? { rowSelection } : {}) },
    onSortingChange: serverSort ? onSortingChange : setLocalSorting,
    manualSorting: serverSort,
    enableRowSelection: selectable,
    onRowSelectionChange,
    onColumnVisibilityChange: setVisibility,
    enableColumnResizing: true, columnResizeMode: "onChange",
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: serverSort ? undefined : getSortedRowModel(),
    defaultColumn: { size: 140, minSize: 60, maxSize: 640 },
  });

  const rows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = rows.length > VIRTUALIZE_AFTER;
  // eslint-disable-next-line react-hooks/incompatible-library
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => rowHeight,
                             overscan: 12, enabled: virtual });
  const items = virtual ? v.getVirtualItems() : null;
  const padTop = items && items.length ? items[0].start : 0;
  const padBottom = items && items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  const shown = items ? items.map((i) => rows[i.index]) : rows;
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide());

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{toolbar}</div>
        <Menu trigger={<Button size="sm" variant="ghost" icon={<Columns3 aria-hidden className="size-3.5" />}>Columns</Button>}>
          <MenuLabel>Show columns</MenuLabel>
          {hideable.map((c) => (
            <MenuCheckbox key={c.id} checked={c.getIsVisible()} onChange={(on) => c.toggleVisibility(on)}>
              {typeof c.columnDef.header === "string" ? c.columnDef.header : c.id}
            </MenuCheckbox>
          ))}
        </Menu>
      </div>
      <div ref={scrollRef} className={cn("relative overflow-auto", isFetching && "opacity-70 transition-opacity")}
        style={{ maxHeight }}>
        <table className="w-full border-separate border-spacing-0 text-sm" style={{ minWidth: table.getTotalSize() }}
          aria-rowcount={rows.length + 1} aria-busy={isFetching || undefined}>
          <caption className="sr-only">{caption}</caption>
          <colgroup>{table.getVisibleLeafColumns().map((c) => <col key={c.id} style={{ width: c.getSize() }} />)}</colgroup>
          <thead className="sticky top-0 z-10 bg-surface">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  const canSort = h.column.getCanSort();
                  return (
                    <th key={h.id} scope="col" aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : undefined}
                      className="relative border-b border-line px-3 py-2 text-left text-xs font-medium text-ink-2 select-none">
                      {h.isPlaceholder ? null : canSort ? (
                        <button type="button" onClick={h.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1 rounded hover:text-ink">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sort === "asc" ? <ArrowUp aria-hidden className="size-3" /> : sort === "desc" ? <ArrowDown aria-hidden className="size-3" />
                            : <ChevronsUpDown aria-hidden className="size-3 opacity-40" />}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                      {h.column.getCanResize() && (
                        <div aria-hidden onMouseDown={h.getResizeHandler()} onTouchStart={h.getResizeHandler()}
                          onDoubleClick={() => h.column.resetSize()}
                          className={cn("absolute top-1.5 right-0 bottom-1.5 w-1.5 cursor-col-resize border-r border-line hover:border-accent",
                            h.column.getIsResizing() && "border-accent")} />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {padTop > 0 && <tr aria-hidden><td style={{ height: padTop }} /></tr>}
            {shown.map((row) => (
              <tr key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}
                aria-selected={selectable ? row.getIsSelected() : undefined}
                className={cn("group hover:bg-surface-2 data-[state=selected]:bg-accent-soft/60",
                  activeRowId === row.id && "bg-surface-2")}
                style={{ height: rowHeight }}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="truncate border-b border-line px-3 py-1.5 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {padBottom > 0 && <tr aria-hidden><td style={{ height: padBottom }} /></tr>}
          </tbody>
        </table>
        {rows.length === 0 && !isFetching && (empty ?? <p className="px-4 py-10 text-center text-sm text-ink-2">Nothing matches these filters.</p>)}
      </div>
    </div>
  );
}
