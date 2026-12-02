import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from './lib/theme';
import { ToastProvider } from './lib/toast';
import { cn } from './lib/utils';
import { useProfiles } from './api/hooks';
import { Sidebar, SidebarProvider, ProfileDrawerProvider, LoadingSpinner } from './components/layout/Sidebar';
import { ProfileDrawer } from './components/layout/ProfileDrawer';
import { OnboardingWizard } from './components/onboarding/OnboardingWizard';
import { Dashboard } from './pages/Dashboard';
import { Jobs } from './pages/Jobs';
import { Applications } from './pages/Applications';
import { Autopilot } from './pages/Autopilot';
import { Analytics } from './pages/Analytics';
import { ProfilePage } from './pages/Profile';
import { Recall } from './pages/Recall';
import { Outreach } from './pages/Outreach';
import { Settings } from './pages/Settings';
import { Miscellaneous } from './pages/Miscellaneous';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

function AppContent() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { data: profiles, isLoading } = useProfiles();
  const needsOnboarding = !isLoading && Array.isArray(profiles) && profiles.length === 0;

  return (
    <BrowserRouter>
      <SidebarProvider>
        <ProfileDrawerProvider>
          <div
            className={cn(
              'flex min-h-screen transition-colors duration-300 relative overflow-x-clip',
              isDark ? 'bg-[#0b1212] text-emerald-50' : 'bg-[#eef3f1] text-slate-900',
            )}
          >
            {/* Soft 2.5D Botanical Jade & Glacier Mist Ambient Orbs */}
            <div
              className="pointer-events-none fixed inset-0 z-0"
              style={{
                background: isDark
                  ? 'radial-gradient(circle at 16% 10%, rgba(20,184,166,0.14) 0%, transparent 44%), radial-gradient(circle at 86% 14%, rgba(56,189,248,0.11) 0%, transparent 40%), radial-gradient(circle at 52% 95%, rgba(16,185,129,0.09) 0%, transparent 45%)'
                  : 'radial-gradient(circle at 16% 10%, rgba(45,212,191,0.2) 0%, transparent 46%), radial-gradient(circle at 88% 12%, rgba(56,189,248,0.18) 0%, transparent 42%), radial-gradient(circle at 68% 90%, rgba(167,243,208,0.24) 0%, transparent 46%)',
              }}
            />
            {isLoading ? (
              <div className="flex-1 flex items-center justify-center relative z-10">
                <LoadingSpinner />
              </div>
            ) : needsOnboarding ? (
              <OnboardingWizard />
            ) : (
              <>
                <Sidebar />
                <ProfileDrawer />
                <main className="flex-1 min-w-0 relative z-10">
                  <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/jobs" element={<Jobs />} />
                    <Route path="/applications" element={<Applications />} />
                    <Route path="/autopilot" element={<Autopilot />} />
                    <Route path="/outreach" element={<Outreach />} />
                    <Route path="/recall" element={<Recall />} />
                    <Route path="/analytics" element={<Analytics />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/misc" element={<Miscellaneous />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </main>
              </>
            )}
          </div>
        </ProfileDrawerProvider>
      </SidebarProvider>
    </BrowserRouter>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AppContent />
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
