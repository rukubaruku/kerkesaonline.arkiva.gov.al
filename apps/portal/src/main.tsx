import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/ibm-plex-serif/500.css';
import '@fontsource/ibm-plex-serif/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/global.css';
import './styles/register.css';
import './styles/account.css';
import './styles/request.css';
import './styles/staff.css';
import './styles/identity.css';
import './styles/help.css';
import { installPressEffect } from './components/press-effect';
import { initI18n } from './lib/i18n';
import { queryClient, useMe } from './lib/api';
import { Layout } from './components/layout';
import { LoginPage } from './pages/login-page';
import { PageSkeleton, TopProgress } from './components/loading';

// Faqet ngarkohen kur hapen: qytetari nuk shkarkon panelin e stafit, faqja e parë hapet më shpejt
const RegisterPage = lazy(() => import('./pages/register/register-page').then((m) => ({ default: m.RegisterPage })));
const AccountPage = lazy(() => import('./pages/account-page').then((m) => ({ default: m.AccountPage })));
const ProfilePage = lazy(() => import('./pages/profile-page').then((m) => ({ default: m.ProfilePage })));
const RequestPage = lazy(() => import('./pages/request/request-page').then((m) => ({ default: m.RequestPage })));
const HelpPage = lazy(() => import('./pages/help-page').then((m) => ({ default: m.HelpPage })));
const StaffApp = lazy(() => import('./pages/staff/staff-app').then((m) => ({ default: m.StaffApp })));
import { citizenReady } from '@arkiva/shared';

function Home() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <PageSkeleton kind="account" />;
  if (!me) return <Navigate to="/regjistrim" replace />;
  return <Navigate to={citizenReady(me) ? '/llogaria' : '/regjistrim'} replace />;
}

installPressEffect();
initI18n();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TopProgress />
      <BrowserRouter>
        <Routes>
          <Route
            path="/staf/*"
            element={
              <Suspense fallback={<PageSkeleton kind="staff" />}>
                <StaffApp />
              </Suspense>
            }
          />
          <Route
            element={
              <Layout>
                <Suspense fallback={<PageSkeleton />}>
                  <Outlet />
                </Suspense>
              </Layout>
            }
          >
            <Route path="/" element={<Home />} />
            <Route
              path="/regjistrim"
              element={
                <Suspense fallback={<PageSkeleton kind="form" />}>
                  <RegisterPage />
                </Suspense>
              }
            />
            <Route path="/hyrje" element={<LoginPage />} />
            <Route path="/ndihme" element={<HelpPage />} />
            <Route
              path="/llogaria"
              element={
                <Suspense fallback={<PageSkeleton kind="account" />}>
                  <AccountPage />
                </Suspense>
              }
            />
            <Route
              path="/profili"
              element={
                <Suspense fallback={<PageSkeleton kind="account" />}>
                  <ProfilePage />
                </Suspense>
              }
            />
            <Route
              path="/kerkesa/:id"
              element={
                <Suspense fallback={<PageSkeleton kind="form" />}>
                  <RequestPage />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
