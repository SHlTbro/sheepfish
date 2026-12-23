import { listAdminCostumes } from "@/domain/costume";
import { requireAdminPage } from "@/lib/admin-auth";
import type { SerializableAdminCostume } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { AdminCostumeList } from "@/components/admin/AdminCostumeList";

export const dynamic = "force-dynamic";

export default async function AdminCostumesPage() {
  await requireAdminPage();
  const runtime = await getRuntime();
  const { items } = await listAdminCostumes({ db: runtime.db });

  const serializable: SerializableAdminCostume[] = items.map((item) => ({
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));

  return <AdminCostumeList initialCostumes={serializable} />;
}
