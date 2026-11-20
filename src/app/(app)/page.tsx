import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth";

export default async function Home() {
  const me = await requireUser();
  redirect(me.isAdmin ? "/dashboard" : "/my-work");
}
