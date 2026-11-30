import { canViewAll } from "@/lib/domain/permissions";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";

export default async function Home() {
  const me = await requireUser();
  redirect(canViewAll(me) ? "/dashboard" : "/my-work");
}
