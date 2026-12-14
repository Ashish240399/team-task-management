"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { deleteProjectAction } from "@/app/actions/projects";
import { deleteSprintAction } from "@/app/actions/sprints";
import { deleteItemAction } from "@/app/actions/items";
import { HoldToDelete } from "@/components/liquid-glass/hold-to-delete";

type Target = { kind: "project" | "sprint" | "task" | "subtask"; id: string; name: string; projectId: string; parentId?: string | null };
export function DeleteControl({ target }: { target: Target }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const label = `Delete ${target.kind}`;
  const scope = target.kind === "project" ? " and all its sprints, tasks and subtasks" : target.kind === "sprint" ? " and all its tasks and subtasks" : target.kind === "task" ? " and all its subtasks" : "";
  return <>
    <Button variant="destructive" size="sm" onClick={() => { setError(""); setOpen(true); }}><Trash2 />{label}</Button>
    <ResponsiveDialog open={open} onOpenChange={(value) => { if (!pending) setOpen(value); }} title={`${label}?`} description={`Permanently delete “${target.name}”${scope}, including time logs, submissions, issues and comments. This cannot be undone.`}>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
        <HoldToDelete label={`Confirm ${label.toLowerCase()}`} pending={pending} onConfirm={() => start(async () => {
          setError("");
          const result = target.kind === "project" ? await deleteProjectAction(target.id) : target.kind === "sprint" ? await deleteSprintAction(target.projectId, target.id) : await deleteItemAction(target.id);
          if (!result.ok) { setError(result.error); return; }
          setOpen(false);
          toast.success(`${target.kind[0].toUpperCase()}${target.kind.slice(1)} deleted`);
          if (target.kind === "project") router.push("/projects");
          else if (target.kind !== "sprint") router.push(target.parentId ? `/items/${target.parentId}` : `/projects/${target.projectId}`);
          router.refresh();
        })} />
      </div>
    </ResponsiveDialog>
  </>;
}
