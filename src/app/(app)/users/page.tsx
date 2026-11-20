import { requireAdminPage } from "@/server/auth";
import { usersAdmin } from "@/server/queries";
import { PageHeader } from "@/components/pages/section";
import { UsersView } from "@/components/users/users-view";

export const metadata = { title: "Team & logins" };

export default async function UsersPage() {
  const me = await requireAdminPage();
  const users = await usersAdmin();
  return (
    <>
      <PageHeader title="Team & logins" subtitle="Create accounts and share the username and password with each person directly. Every password reveal is recorded." />
      <UsersView users={users} me={me.id} />
    </>
  );
}
