import { getPublicOwnerProfile } from "@/domain/profile";
import { getRuntime } from "@/lib/runtime";
import { ContactDrawer } from "@/components/public/ContactDrawer";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const runtime = await getRuntime();
  const profile = await getPublicOwnerProfile(runtime.db);

  return (
    <div className="min-h-dvh pb-24">
      {children}
      <ContactDrawer profile={profile} />
    </div>
  );
}
