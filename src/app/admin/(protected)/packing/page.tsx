import { listAdminPackingSteps } from "@/domain/rules";
import { requireAdminPage } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { PackingManager } from "@/components/admin/PackingManager";

export const dynamic = "force-dynamic";

export default async function AdminPackingPage() {
  await requireAdminPage();
  const runtime = await getRuntime();
  const steps = await listAdminPackingSteps(runtime.db);
  const serializable = steps.map(({ updatedAt: _updatedAt, ...rest }) => {
    void _updatedAt;
    return rest;
  });

  return <PackingManager initialSteps={serializable} />;
}
