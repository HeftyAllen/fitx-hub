import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import type { FeatureId } from "@/lib/feature-access";

/** True once we know someone doesn't have this. While that's still loading, or when it can't be checked, nothing is held back. */
export function useLocked(feature: FeatureId) {
  const access = useFeatureAccess().getAccess(feature);
  return access.state !== "allowed" && !access.loading && !access.error;
}
