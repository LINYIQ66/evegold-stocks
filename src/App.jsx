import { useUi } from '@/components/common/LanguageProvider';
import { LanguageProvider } from '@/components/common/LanguageProvider'
import {lazy,Suspense} from 'react'
import AssetDetail from '@/pages/AssetDetail';
import GuestAccountGate from '@/components/account/GuestAccountGate';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, useLocation, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import USStockPopular from '@/pages/USStockPopular';
import USStockMovers from '@/pages/USStockMovers';
import AboutUs from '@/pages/AboutUs';
import Privacy from '@/pages/Privacy';
import Terms from '@/pages/Terms';

const MetalsNews=lazy(()=>import('@/components/trading/GoldBullionNews'))
const PrivateMarkets=lazy(()=>import('@/components/private/PrivateMarkets'))
const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const AuthenticatedApp = () => {
  const ui = useUi();
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();
  const { pathname } = useLocation();

  // Static draft documents stay readable without account access or an active session.
  if (/^\/(Privacy|Terms)\/?$/i.test(pathname)) {
    return (
      <Routes>
        <Route path="/Privacy" element={<Privacy />} />
        <Route path="/Terms" element={<Terms />} />
      </Routes>
    );
  }

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Keep the public Home and guides accessible outside the wallet.
  if (!isAuthenticated && (/^\/Asset\//i.test(pathname) || ['/', '/wallet', '/account', '/rwaissuance','/privatemarkets'].includes(pathname.toLowerCase().replace(/\/$/, '') || '/'))) {
    return <GuestAccountGate onLogin={navigateToLogin} />
  }

  // Render the main app
  return (
    <Routes>
      <Route path="/MetalsNews/:storyId?" element={<LayoutWrapper currentPageName="Trading"><Suspense fallback={<div role="status">EVE FINANCE…</div>}><MetalsNews standalone /></Suspense></LayoutWrapper>} />
      <Route path="/PrivateMarkets" element={<LayoutWrapper currentPageName="PrivateMarkets"><Suspense fallback={<div className="p-6" role="status">{ui("EVE · Private Markets …")}</div>}><PrivateMarkets /></Suspense></LayoutWrapper>} />
      <Route path="/Asset/:symbol" element={<LayoutWrapper currentPageName="AssetDetail"><AssetDetail /></LayoutWrapper>} />
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <MainPage />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <Page />
            </LayoutWrapper>
          }
        />
      ))}
      <Route path="/USStockPopular" element={<LayoutWrapper currentPageName="USStocks"><USStockPopular /></LayoutWrapper>} />
      <Route path="/USStockMovers" element={<LayoutWrapper currentPageName="USStocks"><USStockMovers /></LayoutWrapper>} />
      <Route path="/UraniumMarket" element={<Navigate to="/USStocks#uranium" replace />} />
      <Route path="/AboutUs" element={<LayoutWrapper currentPageName="AboutUs"><AboutUs /></LayoutWrapper>} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <LanguageProvider><AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider></LanguageProvider>
  )
}

export default App