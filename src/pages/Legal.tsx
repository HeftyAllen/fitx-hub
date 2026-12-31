import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useBrand, useSiteSettings } from "@/contexts/SiteSettingsContext";
import { LEGAL_VERSION, privacyPolicy, REFUNDS_CHANGED, refundPolicy, termsOfUse } from "@/lib/legal";
import logoMark from "@/assets/logo-mark.svg";

const PAGES = {
  privacy: { title: "Privacy policy", text: privacyPolicy, changed: LEGAL_VERSION }, terms: { title: "Terms of use", text: termsOfUse, changed: LEGAL_VERSION }, refunds: { title: "Refund and cancellation policy", text: refundPolicy, changed: REFUNDS_CHANGED },
} as const;

export default function Legal({ page }: { page: keyof typeof PAGES }) {
  const brand = useBrand(logoMark), settings = useSiteSettings(), current = PAGES[page];
  const contact = settings.supportEmail ? `You can reach us at ${settings.supportEmail}.` : "You can reach us through Help & support in the app.";
  const sections = current.text(settings.legalName || brand.name, brand.name, contact);
  return <div className="member-shell min-h-screen px-5 py-6 sm:px-10">
    <div className="mx-auto max-w-2xl pb-16">
      <Link to="/" className="inline-flex items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft size={16} /> Back to {brand.name}</Link>
      <h1 className="mt-10 text-4xl font-bold">{current.title}</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last changed {new Date(`${current.changed}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}</p>
      {sections.map(section => <section key={section.title} className="mt-9">
        <h2 className="text-xl font-bold">{section.title}</h2>
        {section.body && <p className="mt-3 leading-relaxed text-muted-foreground">{section.body}</p>}
        {section.points && <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">{section.points.map(point => <li key={point}>{point}</li>)}</ul>}
      </section>)}
      <p className="mt-12 border-t border-border pt-6 text-sm">{(Object.keys(PAGES) as (keyof typeof PAGES)[]).filter(id => id !== page).map(id => <Link key={id} to={`/${id}`} className="mr-6 inline-block py-1 font-semibold text-primary hover:underline">{PAGES[id].title}</Link>)}</p>
    </div>
  </div>;
}
