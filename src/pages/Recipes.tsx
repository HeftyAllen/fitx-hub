import AppLayout from "@/components/layout/AppLayout";
import MemberPageHeader from "@/components/member/MemberPageHeader";
import RecipeFinder from "@/components/nutrition/RecipeFinder";
import { useAuth } from "@/contexts/AuthContext";
import { logRecipe } from "@/lib/diary";

export default function Recipes() {
  const { user } = useAuth();
  return <AppLayout><div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-24 md:px-6">
    <MemberPageHeader eyebrow="Fresh ideas for your table" title="Recipes worth making." description="Find something you feel like, save it, log it or send the ingredients to your grocery list." />
    <RecipeFinder onLog={(recipe, meal) => user ? logRecipe(user.uid, recipe, meal) : Promise.resolve(false)} />
  </div></AppLayout>;
}
