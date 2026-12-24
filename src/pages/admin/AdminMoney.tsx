import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { usingPostgres } from "@/lib/data/firestore";
import AdminHeader from "@/components/admin/AdminHeader";
import MoneyOverview from "@/components/admin/money/MoneyOverview";
import MemberPlans from "@/components/admin/money/MemberPlans";
import MoneyBook from "@/components/admin/money/MoneyBook";
import PriceEditor from "@/components/admin/money/PriceEditor";
import PaymentSetup from "@/components/admin/money/PaymentSetup";
import RecordEntry from "@/components/admin/money/RecordEntry";
import { useMoney } from "@/components/admin/money/useMoney";
import AdminTabs from "@/components/admin/AdminTabs";

// The book itself lives in the new database. Before the move, plans and prices still work.
const TABS = ([["overview", "Overview"], ["members", "Who's on what"], ["book", "Money book"], ["prices", "Plans and prices"], ["connect", "Take payments"]] as const).filter(([id]) => usingPostgres || id === "members" || id === "prices");
export default function AdminMoney() {
  const [params, setParams] = useSearchParams(), data = useMoney(), [recording, setRecording] = useState<{ member?: string } | null>(null);
  const tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? TABS[0][0], go = (next: string, member = "") => setParams({ ...(next === TABS[0][0] ? {} : { tab: next }), ...(member ? { member } : {}) }, { replace: next === tab });
  return <div className="space-y-6">
    <AdminHeader title="Money">What came in, who has paid, and what your plans cost.</AdminHeader>
    <AdminTabs label="Money" tabs={TABS} value={tab} onChange={next => go(next)} />
    {tab === "overview" && <MoneyOverview data={data} onRecord={() => setRecording({})} onMember={uid => go("members", uid)} />}
    {tab === "members" && <MemberPlans data={data} selected={params.get("member") ?? ""} onSelect={uid => go("members", uid)} onPay={member => setRecording({ member })} />}
    {tab === "book" && <MoneyBook data={data} onRecord={() => setRecording({})} />}
    {tab === "prices" && <PriceEditor data={data} />}
    {tab === "connect" && <PaymentSetup data={data} onRecord={() => setRecording({})} />}
    {recording && <RecordEntry data={data} member={recording.member} onClose={() => setRecording(null)} />}
  </div>;
}
