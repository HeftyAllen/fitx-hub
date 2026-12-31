import { useFeatureAccess } from "@/contexts/FeatureAccessContext";
import { lazy, Suspense, useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, HashRouter, Route, Routes, Navigate } from "react-router-dom";
import { HASH_ROUTES } from "@/lib/app-paths";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { SiteSettingsProvider, useSiteSettings } from "@/contexts/SiteSettingsContext";
import { DEFAULT_BRAND } from "@/lib/site-settings";
import { FeatureAccessProvider } from "@/contexts/FeatureAccessContext";
import FeatureGate from "@/components/member/FeatureGate";
import { featureForPath } from "@/lib/feature-access";
import { useLocation, useSearchParams } from "react-router-dom";
import { safeReturnPath, signInPath } from "@/lib/return-path";
import { waitingInvitation } from "@/lib/coach-codes";
import { AnimatePresence } from "framer-motion";
import OfflineBanner from "@/components/OfflineBanner";
import ThemeSync from "@/components/ThemeSync";
import PushListener from "@/components/PushListener";
import AdminInviteBanner from "@/components/AdminInviteBanner";
import AdminRoute from "@/components/admin/AdminRoute";
import { usingPostgres } from "@/lib/data/firestore";
import { inApp } from "@/lib/in-app";
import { previewing } from "@/lib/preview";
import { useAdmin, AdminProvider } from "@/hooks/useAdmin";
import AdminLayout from "@/components/admin/AdminLayout";
const Landing = lazy(() => import("./pages/Landing"));
const AppIntro = lazy(() => import("./pages/AppIntro"));
const Auth = lazy(() => import("./pages/Auth"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Nutrition = lazy(() => import("./pages/Nutrition"));
const Recipes = lazy(() => import("./pages/Recipes"));
const Progress = lazy(() => import("./pages/Progress"));
const Records = lazy(() => import("./pages/Records"));
const CalendarView = lazy(() => import("./pages/CalendarView"));
const Rewards = lazy(() => import("./pages/Rewards"));
const Settings = lazy(() => import("./pages/Settings"));
const Support = lazy(() => import("./pages/Support"));
const WorkoutPlanner = lazy(() => import("./pages/WorkoutPlanner"));
const WorkoutSession = lazy(() => import("./pages/WorkoutSession"));
const MealPlanner = lazy(() => import("./pages/MealPlanner"));
const Legal = lazy(() => import("./pages/Legal"));
const NotFound = lazy(() => import("./pages/NotFound"));
const TEAM_HOME = { admin: lazy(() => import("./pages/admin/AdminHome")), moderator: lazy(() => import("./pages/admin/ModeratorHome")), staff: lazy(() => import("./pages/admin/AdminSupport")), coach: lazy(() => import("./pages/admin/CoachHome")), readonly: lazy(() => import("./pages/admin/AdminReports")) };
/** Every role opens on a page made for its own job. */
function TeamHome() { const { role } = useAdmin(), Home = role ? TEAM_HOME[role] : null; return Home && <Home />; }
const AdminMoney = lazy(() => import("./pages/admin/AdminMoney"));
const BrandPage = lazy(() => import("./pages/admin/AdminSettings").then(page => ({ default: page.BrandPage })));
const FeaturesPage = lazy(() => import("./pages/admin/AdminSettings").then(page => ({ default: page.FeaturesPage })));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminContent = lazy(() => import("./pages/admin/AdminContent"));
const AdminActivity = lazy(() => import("./pages/admin/AdminActivity"));
const AdminAnnouncements = lazy(
  () => import("./pages/admin/AdminAnnouncements"),
);
const AdminSupport = lazy(() => import("./pages/admin/AdminSupport"));
const AdminMoveData = lazy(() => import("./pages/admin/AdminMoveData"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminReports = lazy(() => import("./pages/admin/AdminReports"));
const Library = lazy(() => import("./pages/Library"));
const GroceryList = lazy(() => import("./pages/GroceryList"));
const Membership = lazy(() => import("./pages/Membership"));
const Checkout = lazy(() => import("./pages/Checkout"));
const AdminCoaching = lazy(() => import("./pages/admin/AdminCoaching"));
const MyCoach = lazy(() => import("./pages/MyCoach"));
const JoinCoach = lazy(() => import("./pages/JoinCoach"));
const Run = lazy(() => import("./pages/Run"));
const RunLive = lazy(() => import("./pages/RunLive"));
const RunActivity = lazy(() => import("./pages/RunActivity"));
const Community = lazy(() => import("./pages/Community"));
import { OfflineProvider } from "@/contexts/OfflineContext";
import AppLock from "@/components/AppLock";
import Spinner from "@/components/PageLoading";
import { curtain } from "@/lib/curtain";
import { auth } from "@/lib/firebase";
import { openedFromLink } from "@/lib/sign-in";
import ProfileRecovery from "@/components/auth/ProfileRecovery";

const queryClient = new QueryClient();


function ProtectedRoute({
  children,
  allowOnboarding = false,
}: {
  children: React.ReactNode;
  allowOnboarding?: boolean;
}) {
  const { user, loading, needsOnboarding, profileError } = useAuth();
  const { pathname, search } = useLocation();
  const { getAccess } = useFeatureAccess(), community = getAccess("community"), library = getAccess("library");
  // Signing out from a page goes home; opening a page while signed out asks for sign-in, then returns to it.
  const wasSignedIn = useRef(false);
  if (user) wasSignedIn.current = true;
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={wasSignedIn.current ? "/" : signInPath(pathname + search)} replace />;
  if (profileError) return <ProfileRecovery />;
  if (needsOnboarding && !allowOnboarding && !previewing)
    return <Navigate to="/onboarding" replace />;
  const feature = featureForPath(pathname);
  // The community feed is open on every plan, so only switching Community off closes the page. Its coach groups check the plan themselves.
  if (feature === "community" && usingPostgres && community.state !== "disabled" && !community.loading && !community.error) return <>{children}</>;
  // Whoever has a coach sees what that coach shares, on every plan. Only switching the coach library off closes the page.
  if (pathname.replace(/\/$/, "") === "/coaching" && usingPostgres && library.state !== "disabled" && !library.loading && !library.error) return <>{children}</>;
  return feature ? <FeatureGate feature={feature}>{children}</FeatureGate> : <>{children}</>;
}

function DashboardGate() {
  const { isAdmin, loading } = useAdmin();
  const { search } = useLocation();
  if (loading) return <Spinner />;
  if (isAdmin && new URLSearchParams(search).get("view") !== "member") return <Navigate to="/admin" replace />;
  return <Dashboard />;
}

function RootRedirect() {
  const { user, loading, needsOnboarding, profileError } = useAuth();
  if (loading) return <Spinner />;
  // Opened as an app it gets its own short introduction instead of the website's front page.
  if (!user && !previewing && inApp()) return <AppIntro />;
  if (!user || previewing) return <Landing />;
  if (profileError) return <ProfileRecovery />;
  if (needsOnboarding) return <Navigate to="/onboarding" replace />;
  return <Navigate to={waitingInvitation() ?? "/dashboard"} replace />;
}

function AuthRedirect() {
  const { user, loading, needsOnboarding, profileError } = useAuth();
  const [searchParams] = useSearchParams();
  if (loading) return <Spinner />;
  if (!user || previewing) return <Auth />;
  if (profileError) return <ProfileRecovery />;
  return (
    <Navigate to={needsOnboarding ? "/onboarding" : safeReturnPath(searchParams.get("next")) ?? waitingInvitation() ?? "/dashboard"} replace />
  );
}

/** An emailed sign-in link lands on the front page. The sign-in page knows what to do with it. */
function LinkLanding() {
  const { pathname } = useLocation(), { user, loading } = useAuth();
  return !loading && !user && pathname !== "/auth" && openedFromLink(auth) ? <Navigate to="/auth" replace /> : null;
}

function OnboardingSession() {
  const { user } = useAuth();
  return <Onboarding key={user?.uid} />;
}

/** Lets the opening end once a real page is there, and remembers when the app carries another brand, so that never opens as Kilojoy. */
function OpeningReady() {
  const { businessName, logoUrl, darkLogoUrl } = useSiteSettings(), own = businessName !== DEFAULT_BRAND || !!logoUrl || !!darkLogoUrl;
  useEffect(() => { try { if (own) localStorage.setItem("fitx-own-brand", "1"); else localStorage.removeItem("fitx-own-brand"); } catch { /* it opens as Kilojoy */ } }, [own]);
  useEffect(() => curtain()?.ready(), []);
  return null;
}

function AppRoutes() {
  return (
    <AnimatePresence mode="wait">
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/auth" element={<AuthRedirect />} />
        <Route path="/privacy" element={<Legal page="privacy" />} />
        <Route path="/terms" element={<Legal page="terms" />} />
        <Route path="/refunds" element={<Legal page="refunds" />} />
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute allowOnboarding>
              <OnboardingSession />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardGate />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workout-planner"
          element={
            <ProtectedRoute>
              <WorkoutPlanner />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workout-session"
          element={
            <ProtectedRoute>
              <WorkoutSession />
            </ProtectedRoute>
          }
        />
        <Route path="/exercise-library" element={<Navigate to="/workout-planner?tab=exercises" replace />} />
        <Route path="/join" element={<JoinCoach />} />
        <Route path="/join/:code" element={<JoinCoach />} />
        <Route path="/coaching" element={<ProtectedRoute><MyCoach /></ProtectedRoute>} />
        <Route path="/run" element={<ProtectedRoute><Run /></ProtectedRoute>} />
        <Route path="/run/live" element={<ProtectedRoute><RunLive /></ProtectedRoute>} />
        <Route path="/run/activity" element={<ProtectedRoute><RunActivity /></ProtectedRoute>} />
        <Route path="/community" element={<ProtectedRoute><Community /></ProtectedRoute>} />
        <Route
          path="/nutrition"
          element={
            <ProtectedRoute>
              <Nutrition />
            </ProtectedRoute>
          }
        />
        <Route
          path="/recipes"
          element={
            <ProtectedRoute>
              <Recipes />
            </ProtectedRoute>
          }
        />
        <Route
          path="/meal-planner"
          element={
            <ProtectedRoute>
              <MealPlanner />
            </ProtectedRoute>
          }
        />
        <Route
          path="/progress"
          element={
            <ProtectedRoute>
              <Progress />
            </ProtectedRoute>
          }
        />
        <Route
          path="/records"
          element={
            <ProtectedRoute>
              <Records />
            </ProtectedRoute>
          }
        />
        <Route
          path="/calendar"
          element={
            <ProtectedRoute>
              <CalendarView />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rewards"
          element={
            <ProtectedRoute>
              <Rewards />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/support"
          element={
            <ProtectedRoute>
              <Support />
            </ProtectedRoute>
          }
        />
        <Route
          path="/library"
          element={
            <ProtectedRoute>
              <Library />
            </ProtectedRoute>
          }
        />
        <Route
          path="/grocery"
          element={
            <ProtectedRoute>
              <GroceryList />
            </ProtectedRoute>
          }
        />
        <Route path="/grocery-list" element={<ProtectedRoute><GroceryList /></ProtectedRoute>} />
        <Route path="/membership/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
        <Route path="/membership" element={<ProtectedRoute><Membership /></ProtectedRoute>} />

        {/* Admin */}
        <Route
          path="/admin"
          element={
            <AdminRoute>
              <AdminLayout />
            </AdminRoute>
          }
        >
          <Route
            index
            element={
              <AdminRoute section="overview">
                <TeamHome />
              </AdminRoute>
            }
          />
          <Route
            path="users"
            element={
              <AdminRoute section="users">
                <AdminUsers />
              </AdminRoute>
            }
          />
          <Route
            path="content"
            element={
              <AdminRoute section="content">
                <AdminContent />
              </AdminRoute>
            }
          />
          <Route
            path="coaching"
            element={
              <AdminRoute section="coaching">
                <AdminCoaching />
              </AdminRoute>
            }
          />
          <Route path="community" element={<AdminRoute section="community"><Community team /></AdminRoute>} />
          <Route
            path="activity"
            element={
              <AdminRoute section="activity">
                <AdminActivity />
              </AdminRoute>
            }
          />
          <Route
            path="announcements"
            element={
              <AdminRoute section="announcements">
                <AdminAnnouncements />
              </AdminRoute>
            }
          />
          <Route
            path="support"
            element={
              <AdminRoute section="support">
                <AdminSupport />
              </AdminRoute>
            }
          />
          {import.meta.env.VITE_FITX_DB_URL && <Route path="move-data" element={<AdminRoute section="settings"><AdminMoveData /></AdminRoute>} />}
          <Route path="money" element={<AdminRoute section="money"><AdminMoney /></AdminRoute>} />
          <Route path="brand" element={<AdminRoute section="brand"><BrandPage /></AdminRoute>} />
          <Route path="features" element={<AdminRoute section="features"><FeaturesPage /></AdminRoute>} />
          <Route
            path="settings"
            element={
              <AdminRoute section="settings">
                <AdminSettings />
              </AdminRoute>
            }
          />
          <Route
            path="reports"
            element={
              <AdminRoute section="reports">
                <AdminReports />
              </AdminRoute>
            }
          />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </AnimatePresence>
  );
}

const AppRouter = HASH_ROUTES ? HashRouter : BrowserRouter;

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AppRouter>
        <AuthProvider>
          <OfflineProvider>
            <AdminProvider>
              <ThemeSync />
              <SiteSettingsProvider>
                <PushListener />
                <FeatureAccessProvider>
                <LinkLanding />
                <OpeningReady />
                <AppLock>
                <OfflineBanner />
                <AdminInviteBanner />
                <Suspense fallback={<Spinner />}>
                  <AppRoutes />
                </Suspense>
                </AppLock>
                </FeatureAccessProvider>
              </SiteSettingsProvider>
            </AdminProvider>
          </OfflineProvider>
        </AuthProvider>
      </AppRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
