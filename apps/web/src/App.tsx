import { Suspense, lazy } from 'react';
import { MotionConfig } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';
import { DemoWorkspaceProvider } from './context/DemoWorkspaceContext';
import { AuthProvider } from './context/AuthContext';
import { PanelSkeleton } from './components/ui/StateViews';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const MatchDiscoveryPage = lazy(() =>
  import('./pages/MatchDiscoveryPage').then((m) => ({ default: m.MatchDiscoveryPage })),
);
const DetectiveWorkspacePage = lazy(() =>
  import('./pages/DetectiveWorkspacePage').then((m) => ({ default: m.DetectiveWorkspacePage })),
);
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const ReportLostPage = lazy(() =>
  import('./pages/ReportLostPage').then((m) => ({ default: m.ReportLostPage })),
);
const ReportFoundPage = lazy(() =>
  import('./pages/ReportFoundPage').then((m) => ({ default: m.ReportFoundPage })),
);
const VerificationCenterPage = lazy(() =>
  import('./pages/VerificationCenterPage').then((m) => ({ default: m.VerificationCenterPage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const RecoveryPage = lazy(() =>
  import('./pages/RecoveryPage').then((m) => ({ default: m.RecoveryPage })),
);
const ModeratorPage = lazy(() =>
  import('./pages/ModeratorPage').then((m) => ({ default: m.ModeratorPage })),
);

const queryClient = new QueryClient();

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-5xl p-6">
      <PanelSkeleton rows={4} />
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/matches" element={<MatchDiscoveryPage />} />
        <Route path="/workspace" element={<DetectiveWorkspacePage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/report/lost" element={<ReportLostPage />} />
        <Route path="/report/found" element={<ReportFoundPage />} />
        <Route path="/verification" element={<VerificationCenterPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/recovery" element={<RecoveryPage />} />
        <Route path="/moderator" element={<ModeratorPage />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <DemoWorkspaceProvider>
          <MotionConfig reducedMotion="user">
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </MotionConfig>
        </DemoWorkspaceProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
