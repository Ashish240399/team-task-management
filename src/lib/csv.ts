type Cell = string | number | null | undefined;

/** RPT-8: CSV with every cell quoted; text that looks like a formula is neutralised. */
export function toCsv(rows: Cell[][]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          let s = c === null || c === undefined ? "" : String(c);
          if (typeof c === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
          return `"${s.replace(/"/g, '""')}"`;
        })
        .join(","),
    )
    .join("\n");
}
