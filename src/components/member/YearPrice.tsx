import { offerDay, type YearOffer } from "@/lib/plan-pricing";

/** The usual price crossed out, read aloud as what it is. */
export const WasPrice = ({ text, className = "" }: { text: string; className?: string }) => <s className={`tabular-nums decoration-2 opacity-70 ${className}`}><span className="sr-only">Usually </span>{text}</s>;
/** Says when it ends and what happens then, so the offer is never a surprise either way. */
export const offerWords = (offer: YearOffer, usual: string) => `Launch offer until ${offerDay(offer)}. After that a year costs ${usual}.`;
