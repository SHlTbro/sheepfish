import { cache } from "react";
import { getPublicOwnerProfile, type PublicOwnerProfile } from "@/domain/profile";
import { getRuntime } from "@/lib/runtime";

export const getCachedPublicOwnerProfile = cache(async (): Promise<PublicOwnerProfile> => {
  const runtime = await getRuntime();
  return getPublicOwnerProfile(runtime.db);
});
