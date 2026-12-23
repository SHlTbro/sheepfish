import { notFound } from "next/navigation";
import { getAdminCostumeById } from "@/domain/costume";
import { requireAdminPage } from "@/lib/admin-auth";
import { parsePositiveIntId, type SerializableAdminCostume } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { AdminCostumeForm } from "@/components/admin/AdminCostumeForm";

export const dynamic = "force-dynamic";

export default async function AdminEditCostumePage(props: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPage();
  const { id: rawId } = await props.params;
  const id = parsePositiveIntId(rawId);
  if (id === null) {
    notFound();
  }

  const runtime = await getRuntime();
  const costume = await getAdminCostumeById({ db: runtime.db, id });
  if (!costume) {
    notFound();
  }

  const serializable: SerializableAdminCostume = {
    ...costume,
    createdAt: costume.createdAt.toISOString(),
    updatedAt: costume.updatedAt.toISOString(),
  };

  return <AdminCostumeForm mode="edit" initialCostume={serializable} />;
}
