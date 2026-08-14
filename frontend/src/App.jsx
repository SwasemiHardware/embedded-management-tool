import { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useRecoilState } from 'recoil';
import { useQueryClient } from '@tanstack/react-query';

// State & Auth
import { isAuthLoadingAtom, accessTokenAtom, userAtom } from './state/atoms.jsx';
import ProtectedRoute from './components/auth/ProtectedRoute.jsx';

// Pages & Layout
import LoginPage from './components/auth/LoginPage.jsx';
import MainLayout from './components/dashboard/Layout/MainLayout.jsx';
import InventoryPage from './components/dashboard/pages/InventoryPage.jsx';
import ComponentList from './components/dashboard/components/ComponentList.jsx';
import ComponentTypeGrid from './components/dashboard/components/ComponentTypeGrid.jsx';
import ComponentDetailPage from './components/dashboard/pages/ComponentDetailPage.jsx';
import StockLedgerPage from './components/dashboard/pages/StockLedgerPage.jsx';
import DesignPage from './components/dashboard/pages/DesignPage.jsx';
import DashboardPage from './components/dashboard/pages/DashboardPage.jsx';
import ProductsPage from './components/dashboard/pages/ProductsPage.jsx';
import BomPage from './components/dashboard/pages/BomPage.jsx';
import VendorsPage from './components/dashboard/pages/VendorsPage.jsx';
import SettingsPage from './components/dashboard/pages/SettingsPage.jsx';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const DashboardLoader = () => (
  <div className="min-h-screen bg-surface-base flex flex-col items-center justify-center gap-6 transition-colors duration-300">
    <div className="relative w-8 h-8">
      <div className="absolute inset-0 border-[3px] border-border rounded-full"></div>
      <div className="absolute inset-0 border-[3px] border-accent border-t-transparent rounded-full animate-spin"></div>
    </div>
    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] animate-pulse text-ink-muted">
      Initializing System
    </div>
  </div>
);

function App() {
  const [isAuthLoading, setIsAuthLoading] = useRecoilState(isAuthLoadingAtom);
  const [accessToken, setAccessToken] = useRecoilState(accessTokenAtom);
  const [, setUser] = useRecoilState(userAtom);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  useEffect(() => {
    const authenticateUser = async () => {
      try {
        const response = await fetch("http://localhost:8000/api/auth/refresh", {
          method: "POST",
          credentials: "include",
        });

        if (response.ok) {
          const data = await response.json();
          setAccessToken(data.access_token);
          setUser(data.user);
          queryClient.setQueryData(['user'], data.user);
          
          if (location.pathname === "/") {
            navigate("/dashboard", { replace: true });
          }
        } else {
          setAccessToken(null);
        }
      } catch (err) {
        console.error("Auth check Failed", err);
      } finally {
        setIsAuthLoading(false);
      }
    };
    authenticateUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isAuthLoading) {
    return <DashboardLoader />;
  }

  return (
    <Routes>
      {/* Public Route */}
      <Route 
        path="/" 
        element={accessToken ? <Navigate to="/dashboard" replace /> : <LoginPage />} 
      />

      {/* --- Protected Routes Workspace --- */}
      <Route element={<ProtectedRoute />}>
        {/* MainLayout acts as the persistent shell (Dock, TopBar, Footer) */}
        <Route element={<MainLayout />}>
          
          {/* User Level Routes */}
          <Route element={<ProtectedRoute allowedRoles={['user', 'admin']} />}>
            <Route path="/dashboard" element={<DashboardPage />} />

            <Route path="/inventory/*" element={<InventoryPage />}>
              <Route path="components" element={<ComponentList />} />
              <Route path="types" element={<ComponentTypeGrid />} />
              <Route path="stock-ledger" element={<StockLedgerPage />} />
              <Route index element={<Navigate to="components" replace />} />
            </Route>

            <Route path="/design" element={<DesignPage />} />

            <Route path="/inventory/:id" element={<ComponentDetailPage />} />

            {/* Future Modules */}
            <Route path="/bom" element={<BomPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/vendors" element={<VendorsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

        </Route>
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

export default App;