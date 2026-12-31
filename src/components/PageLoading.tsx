import LiveBell from "@/components/LiveBell";
import { useCurtainHold } from "@/lib/curtain";

/** A whole page that isn't there yet. Behind the opening it keeps that closed; after that the logo waits, quietly, until the page arrives. */
export default function PageLoading() {
  useCurtainHold();
  return <div className="page-loading" data-page-loading><LiveBell busy style={{ "--u": "96px" } as React.CSSProperties} /></div>;
}
