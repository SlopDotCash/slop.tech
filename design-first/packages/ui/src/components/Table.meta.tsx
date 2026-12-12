import { expect, within } from "storybook/test";
import type { ComponentMeta } from "vibestack/stories";
import {
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  type TableProps,
  TableRow,
} from "./Table.tsx";

export const meta: ComponentMeta<TableProps> = {
  args: {
    children: (
      <>
        <TableCaption>Monthly usage summary</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Line</TableHead>
            <TableHead className="text-right">Provider</TableHead>
            <TableHead className="text-right">You pay</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow selected>
            <TableCell>Machines</TableCell>
            <TableCell className="text-right tabular-nums">$12.40</TableCell>
            <TableCell className="text-right tabular-nums">$14.88</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Hosting</TableCell>
            <TableCell className="text-right tabular-nums">$3.10</TableCell>
            <TableCell className="text-right tabular-nums">$3.72</TableCell>
          </TableRow>
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>Total</TableCell>
            <TableCell className="text-right tabular-nums">$15.50</TableCell>
            <TableCell className="text-right tabular-nums">$18.60</TableCell>
          </TableRow>
        </TableFooter>
      </>
    ),
  },
  play: {
    Default: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = within(canvasElement);
      await expect(canvas.getByRole("table", { name: "Monthly usage summary" })).toBeTruthy();
      await expect(canvas.getAllByRole("columnheader")).toHaveLength(3);
      await expect(canvas.getAllByRole("row")).toHaveLength(4);
    },
  },
};
