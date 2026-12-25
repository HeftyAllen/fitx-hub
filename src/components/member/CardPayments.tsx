import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, XCircle } from "lucide-react";
import { usingPostgres } from "@/lib/data/firestore";
import { useAuth } from "@/contexts/AuthContext";
import { payments } from "@/lib/payments";

export const useMyPayments = () => { const { user } = useAuth(); return useQuery({ queryKey: ["my-payments", user?.uid], queryFn: payments.mine, enabled: usingPostgres && !!user, staleTime: 10_000, refetchOnWindowFocus: true }); };

/** What Paystack said about the payment someone has just come back from. */
export function PaymentResult({ reference, onDone }: { reference: string; onDone: () => void }) {
  const client = useQueryClient(), asked = useRef("");
  const check = useMutation({ mutationFn: () => payments.confirm(reference), retry: 2, onSuccess: () => void client.invalidateQueries({ queryKey: ["my-payments"] }) });
  const { mutate } = check; useEffect(() => { if (asked.current !== reference) { asked.current = reference; mutate(); } }, [reference, mutate]);
  const state = check.isError ? "lost" : check.data?.status ?? "checking", again = <button className="member-action secondary" onClick={() => check.mutate()}>Check again</button>;
  return <section role="status" aria-label="Your payment" className="member-card flex flex-wrap items-center gap-4 p-5">
    <span className="member-tone-icon" data-tone={state === "paid" ? "mint" : state === "failed" ? "rose" : "amber"}>{state === "paid" ? <CheckCircle2 size={22} /> : state === "failed" ? <XCircle size={22} /> : <CreditCard size={22} />}</span>
    <div className="min-w-0 flex-1"><p className="font-semibold">{state === "paid" ? "Payment received. Your plan is open." : state === "failed" ? "That payment didn't go through" : state === "checking" ? "Checking your payment…" : state === "pending" ? "No payment has come through yet" : "We couldn't check your payment"}</p>
      <p className="mt-1 text-sm text-muted-foreground">{state === "paid" ? "Everything on it is ready to use." : state === "failed" ? "You weren't charged. You can try again below." : state === "checking" ? "This takes a few seconds." : "If you approved it, your plan opens by itself as soon as the bank confirms, so don't pay twice. If you closed the window without paying, just choose a plan again below."}</p></div>
    {(state === "pending" || state === "lost") && again}{(state === "paid" || state === "failed") && <button className="member-action secondary" onClick={onDone}>Done</button>}
  </section>;
}
