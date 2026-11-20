"use client";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toCsv } from "@/lib/csv";

/** RPT-8: every report can be downloaded as CSV. */
export function CsvButton({ filename, rows, label = "CSV", className }: { filename: string; rows: (string | number | null)[][]; label?: string; className?: string }) {
  return (
    <Button
      variant="outline"
      className={className}
      disabled={rows.length <= 1}
      onClick={() => {
        const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
        const a = Object.assign(document.createElement("a"), { href: url, download: filename });
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Download />
      {label}
    </Button>
  );
}
