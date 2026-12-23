import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useBrand, useSiteSettings } from "@/contexts/SiteSettingsContext";
import { LEGAL_VERSION, privacyPolicy, termsOfUse } from "@/lib/legal";
import logoMark from "@/assets/logo-mark.png";

export default function Legal({ page }: { page: "privacy" | "terms" }) {
  const brand = useBrand(logoMark), settings = useSiteSettings(), privacy = page === "privacy";
  const contact = settings.supportEmail ? `You can reach us at ${settings.supportEmail}.` : "You can reach us through Help & support in the app.";
  const sections = (privacy ? privacyPolicy : termsOfUse)(settings.legalName || brand.name, brand.name, contact);
  return <div className="member-shell min-h-screen px-5 py-6 sm:px-10">
    <div className="mx-auto max-w-2xl pb-16">
      <Link to="/" className="inline-flex items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft size={16} /> Back to {brand.name}</Link>
      <h1 className="mt-10 text-4xl font-bold">{privacy ? "Privacy policy" : "Terms of use"}</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last changed {new Date(`${LEGAL_VERSION}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}</p>
      {sections.map(section => <section key={section.title} className="mt-9">
        <h2 className="text-xl font-bold">{section.title}</h2>
        {section.body && <p className="mt-3 leading-relaxed text-muted-foreground">{section.body}</p>}
        {section.points && <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">{section.points.map(point => <li key={point}>{point}</li>)}</ul>}
      </section>)}
      <p className="mt-12 border-t border-border pt-6 text-sm"><Link to={privacy ? "/terms" : "/privacy"} className="font-semibold text-primary hover:underline">{privacy ? "Read the terms of use" : "Read the privacy policy"}</Link></p>
    </div>
  </div>;
}
