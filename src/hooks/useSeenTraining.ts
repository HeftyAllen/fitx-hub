import { useEffect } from "react";
import { toast } from "sonner";
import { usingPostgres } from "@/lib/data/firestore";
import { social } from "@/lib/social";

/** Lets the community see that someone is training, if they chose that, and shows them who is cheering. Never gets in the way of the workout. */
export function useSeenTraining(uid: string, what: string, on: boolean) {
  useEffect(() => {
    if (!usingPostgres || !on) return;
    let over = false, seen = true;
    const say = () => { if (seen) social.training(what, true).then(names => { if (over || !names?.length) return; toast(`${names.length > 2 ? `${names[0]} and ${names.length - 1} others are` : names.length > 1 ? `${names.join(" and ")} are` : `${names[0]} is`} cheering you on`, { duration: 9000 }); navigator.vibrate?.([60, 60, 60]); }, () => {}); };
    // Only people who turned this on are asked about every minute.
    social.me().then(me => { seen = !!me.joined && !!me.live; if (!over) say(); }, () => { seen = false; });
    const timer = setInterval(say, 60_000);
    return () => { over = true; clearInterval(timer); if (seen) void social.training("", false).catch(() => {}); };
  }, [uid, what, on]);
}
