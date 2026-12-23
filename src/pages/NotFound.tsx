import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useBrand } from "@/contexts/SiteSettingsContext";
import logoMark from "@/assets/logo-mark.png";

const NotFound = () => {
  const location = useLocation();
  const brand = useBrand(logoMark);

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <main className="member-shell grid min-h-screen place-items-center px-5 py-16">
      <div className="w-full max-w-md">
        <img src={brand.logo} alt={brand.name} className="h-14 w-auto" />
        <h1 className="mt-8 text-4xl font-bold">Page not found</h1>
        <p className="mt-4 break-words leading-relaxed text-muted-foreground">There's nothing at <span className="font-medium text-foreground">{location.pathname}</span>. The link may be old or mistyped.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/" className="member-action large">Go to home</Link>
          <Link to="/support" className="member-action secondary large">Get help</Link>
        </div>
      </div>
    </main>
  );
};

export default NotFound;
