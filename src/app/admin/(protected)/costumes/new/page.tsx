import { requireAdminPage } from "@/lib/admin-auth";
import { AdminCostumeForm } from "@/components/admin/AdminCostumeForm";

export const dynamic = "force-dynamic";

export default async function AdminNewCostumePage() {
  await requireAdminPage();
  return <AdminCostumeForm mode="create" />;
}
