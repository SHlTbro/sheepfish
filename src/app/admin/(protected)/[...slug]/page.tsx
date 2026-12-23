import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function AdminCatchAllPage() {
  await requireAdminPage();
  notFound();
}
