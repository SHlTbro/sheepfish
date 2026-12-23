import { getAdminOwnerProfile } from "@/domain/profile";
import { requireAdminPage } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { OwnerProfileEditor } from "@/components/admin/OwnerProfileEditor";

export const dynamic = "force-dynamic";

export default async function AdminProfilePage() {
  await requireAdminPage();
  const runtime = await getRuntime();
  const profile = await getAdminOwnerProfile(runtime.db);
  const { updatedAt: _updatedAt, ...serializable } = profile;
  void _updatedAt;

  return <OwnerProfileEditor initialProfile={serializable} />;
}
