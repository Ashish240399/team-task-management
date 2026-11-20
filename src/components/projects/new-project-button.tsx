"use client";
import { useState } from "react";
import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProjectFormDialog } from "./project-form";
import type { UserLite } from "@/server/queries";

export function NewProjectButton({ users, autoOpen }: { users: UserLite[]; autoOpen?: boolean }) {
  const [open, setOpen] = useState(!!autoOpen);
  return (
    <>
      <Button onClick={() => setOpen(true)}><FolderPlus />New project</Button>
      {open && <ProjectFormDialog open onOpenChange={setOpen} users={users} />}
    </>
  );
}
