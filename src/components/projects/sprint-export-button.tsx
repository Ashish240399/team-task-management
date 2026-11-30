"use client";
import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authenticatedFetch } from "@/lib/api-client";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function SprintExportButton({ projectId, sprintId, sprintName }: { projectId: string; sprintId: string; sprintName: string }) {
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const download = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true);
    try {
      const response = await authenticatedFetch(`/api/projects/${encodeURIComponent(projectId)}/sprints/${encodeURIComponent(sprintId)}/export`, { headers: { Accept: XLSX } });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body.error === "string" ? body.error : "Could not download the sprint report. Please try again.");
      }
      if (!response.headers.get("content-type")?.toLowerCase().startsWith(XLSX)) throw new Error("The server did not return an Excel workbook. Please refresh and try again.");
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "sprint-hours.xlsx";
      const url = URL.createObjectURL(await response.blob());
      const anchor = Object.assign(document.createElement("a"), { href: url, download: filename, hidden: true });
      try { document.body.appendChild(anchor); anchor.click(); }
      finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not download the sprint report. Please try again.");
    } finally {
      inFlight.current = false; setBusy(false);
    }
  };
  return <Button variant="outline" size="sm" disabled={busy} loading={busy} aria-label={`Download Excel for ${sprintName}`} onClick={download}><Download />{busy ? "Preparing Excel…" : "Download Excel"}</Button>;
}
