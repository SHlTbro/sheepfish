import { getCachedPublicOwnerProfile } from "@/lib/public-profile-cache";
import { ContactDrawer } from "@/components/public/ContactDrawer";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const profile = await getCachedPublicOwnerProfile();

  return (
    <div className="min-h-dvh pb-24">
      {children}
      <ContactDrawer profile={profile} />
    </div>
  );
}
