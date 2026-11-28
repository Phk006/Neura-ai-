import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { lazy, Suspense } from "react";
import { Redirect, Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import AppShell from "./components/neura/AppShell";
import { NeuraSplash } from "./components/neura/Brand";
import { AssistantProvider } from "./contexts/AssistantContext";
import { AuthProvider, useAuth } from "./lib/auth";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";

const Overview = lazy(() => import("./pages/Overview"));
const Assistant = lazy(() => import("./pages/Assistant"));
const Voice = lazy(() => import("./pages/Voice"));
const Automations = lazy(() => import("./pages/Automations"));
const Apps = lazy(() => import("./pages/Apps"));
const Memory = lazy(() => import("./pages/Memory"));
const Activity = lazy(() => import("./pages/Activity"));
const Settings = lazy(() => import("./pages/Settings"));
const OAuthCallback = lazy(() => import("./pages/OAuthCallback"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

function Gate() {
  const { session, loading, recovery } = useAuth();
  if (loading) return <NeuraSplash />;
  if (recovery) return <Suspense fallback={<NeuraSplash />}><ResetPassword /></Suspense>;

  if (!session) {
    return (
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/reset-password">
          <Suspense fallback={<NeuraSplash />}><ResetPassword /></Suspense>
        </Route>
        <Route><Redirect to="/login" /></Route>
      </Switch>
    );
  }

  return (
    <AssistantProvider>
      <AppShell>
        <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Loading…</div>}>
          <Switch>
            <Route path="/" component={Overview} />
            <Route path="/assistant" component={Assistant} />
            <Route path="/voice" component={Voice} />
            <Route path="/automations" component={Automations} />
            <Route path="/apps" component={Apps} />
            <Route path="/memory" component={Memory} />
            <Route path="/activity" component={Activity} />
            <Route path="/settings" component={Settings} />
            <Route path="/integrations/:provider/callback" component={OAuthCallback} />
            <Route path="/login"><Redirect to="/" /></Route>
            <Route path="/reset-password"><Redirect to="/settings" /></Route>
            <Route component={NotFound} />
          </Switch>
        </Suspense>
      </AppShell>
    </AssistantProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <Toaster theme="dark" position="top-right" />
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </TooltipProvider>
    </ErrorBoundary>
  );
}
