import { getCachedPublicOwnerProfile } from "@/lib/public-profile-cache";
import { ContactContextProvider } from "@/components/public/ContactContext";
import { ContactDrawer } from "@/components/public/ContactDrawer";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const profile = await getCachedPublicOwnerProfile();

  return (
    <ContactContextProvider>
      <div className="min-h-dvh pb-24">
        {children}
        <ContactDrawer profile={profile} />
      </div>
    </ContactContextProvider>
  );
}
