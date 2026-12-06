import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/global.css';
import './styles/register.css';
import './styles/account.css';
import './styles/request.css';
import './styles/staff.css';
import { queryClient, useMe } from './lib/api';
import { Layout } from './components/layout';
import { RegisterPage } from './pages/register/register-page';
import { LoginPage } from './pages/login-page';
import { AccountPage } from './pages/account-page';
import { RequestPage } from './pages/request/request-page';
import { StaffApp } from './pages/staff/staff-app';
import { Loader, TopProgress } from './components/loading';

function Home() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <Loader />;
  if (!me) return <Navigate to="/regjistrim" replace />;
  return <Navigate to={me.emailVerified && me.idStatus !== 'E_PAVERIFIKUAR' && me.idStatus !== 'NE_PERPUNIM' ? '/llogaria' : '/regjistrim'} replace />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TopProgress />
      <BrowserRouter>
        <Routes>
          <Route path="/staf/*" element={<StaffApp />} />
          <Route
            element={
              <Layout>
                <Outlet />
              </Layout>
            }
          >
            <Route path="/" element={<Home />} />
            <Route path="/regjistrim" element={<RegisterPage />} />
            <Route path="/hyrje" element={<LoginPage />} />
            <Route path="/llogaria" element={<AccountPage />} />
            <Route path="/kerkesa/:id" element={<RequestPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
