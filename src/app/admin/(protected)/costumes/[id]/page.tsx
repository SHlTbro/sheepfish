import { notFound } from "next/navigation";
import { getAdminCostumeById } from "@/domain/costume";
import {
  getDefaultWatermarkText,
  listAdminCostumeMedia,
  listAdminExternalVideoLinks,
} from "@/domain/costume-media";
import type {
  SerializableAdminCostumeMedia,
  SerializableAdminExternalVideoLink,
} from "@/domain/costume-media-shared";
import { getUpcomingScheduleSummaryForCostume } from "@/domain/schedule";
import { requireAdminPage } from "@/lib/admin-auth";
import { parsePositiveIntId, type SerializableAdminCostume } from "@/lib/costume-shared";
import { getRuntime } from "@/lib/runtime";
import { AdminCostumeForm } from "@/components/admin/AdminCostumeForm";
import { CostumeMediaManager } from "@/components/admin/CostumeMediaManager";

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
  const [costume, scheduleSummary] = await Promise.all([
    getAdminCostumeById({ db: runtime.db, id }),
    getUpcomingScheduleSummaryForCostume({ db: runtime.db, costumeId: id }),
  ]);
  if (!costume) {
    notFound();
  }

  const [media, links, defaultWatermarkText] = await Promise.all([
    listAdminCostumeMedia({ db: runtime.db, costumeId: costume.id }),
    listAdminExternalVideoLinks({
      db: runtime.db,
      costumeId: costume.id,
      scope: "costume_showcase",
    }),
    getDefaultWatermarkText(runtime.db),
  ]);

  const serializable: SerializableAdminCostume = {
    ...costume,
    createdAt: costume.createdAt.toISOString(),
    updatedAt: costume.updatedAt.toISOString(),
  };

  const serializableGallery: SerializableAdminCostumeMedia[] = media.galleryPhotos.map(
    (item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })
  );

  const serializableClip: SerializableAdminCostumeMedia | null = media.shortClip
    ? {
        ...media.shortClip,
        createdAt: media.shortClip.createdAt.toISOString(),
      }
    : null;

  const serializableLinks: SerializableAdminExternalVideoLink[] = links.map((link) => ({
    ...link,
    createdAt: link.createdAt.toISOString(),
  }));

  return (
    <div className="space-y-6">
      <AdminCostumeForm
        mode="edit"
        initialCostume={serializable}
        scheduleSummary={scheduleSummary}
      />
      <CostumeMediaManager
        costumeId={costume.id}
        initialGalleryPhotos={serializableGallery}
        initialShortClip={serializableClip}
        initialLinks={serializableLinks}
        defaultWatermarkText={defaultWatermarkText}
      />
    </div>
  );
}
