import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { DataTable } from "../components/ui/DataTable";

type Row = { id: string; name: string; score: number };
const rows: Row[] = Array.from({ length: 5000 }, (_, i) => ({ id: String(i), name: `App ${i + 1}`, score: ((i * 37) % 100) / 100 }));
const columns: ColumnDef<Row>[] = [
  { id: "name", accessorKey: "name", header: "App" },
  { id: "score", accessorKey: "score", header: "Confidence", cell: (c) => c.getValue<number>().toFixed(2) },
];

const meta: Meta = { title: "Data/DataTable" };
export default meta;

/** 5,000 rows: only the rows in view are in the DOM (see the unit test that counts them). */
export const VirtualizedSelectable: StoryObj = {
  render: function Story() {
    const [sel, setSel] = useState<Record<string, boolean>>({});
    return <DataTable data={rows} columns={columns} getRowId={(r) => r.id} caption="Synthetic rows for scrolling"
      rowSelection={sel} onRowSelectionChange={setSel} maxHeight={480} />;
  },
};
