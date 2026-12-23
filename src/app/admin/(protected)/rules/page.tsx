import { listAdminRuleSections } from "@/domain/rules";
import { requireAdminPage } from "@/lib/admin-auth";
import { getRuntime } from "@/lib/runtime";
import { RulesManager } from "@/components/admin/RulesManager";

export const dynamic = "force-dynamic";

export default async function AdminRulesPage() {
  await requireAdminPage();
  const runtime = await getRuntime();
  const rules = await listAdminRuleSections(runtime.db);
  const serializable = rules.map(({ updatedAt: _updatedAt, ...rest }) => {
    void _updatedAt;
    return rest;
  });

  return <RulesManager initialRules={serializable} />;
}
