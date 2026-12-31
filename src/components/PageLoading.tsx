import LiveBell from "@/components/LiveBell";
import { useCurtainHold } from "@/lib/curtain";

/** A whole page that isn't there yet. Behind the opening it keeps that closed; after that the bell swings until the page arrives. */
export default function PageLoading() {
  useCurtainHold();
  return <div className="page-loading" data-page-loading><LiveBell mood="busy" style={{ "--u": "112px" } as React.CSSProperties} /></div>;
}
