import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/common/Layout';
import Login from './pages/Login';
import Landing from './pages/Landing';
import Spinner from './components/common/Spinner';

// Admin pages
import AdminDashboard from './pages/admin/Dashboard';
import ProductMaster from './pages/admin/ProductMaster';
import VariantManagement from './pages/admin/VariantManagement';
import StockView from './pages/admin/StockView';
import ShortageDashboard from './pages/admin/ShortageDashboard';
import UserManagement from './pages/admin/UserManagement';
import RackManagement from './pages/admin/RackManagement';
import GateVerification from './pages/admin/GateVerification';
import StockIn from './pages/admin/StockIn';
import ProductPhotoManager from './pages/admin/ProductPhotoManager';

// Salesman pages
import SalesmanDashboard from './pages/salesman/Dashboard';
import NewOrder from './pages/salesman/NewOrder';
import SalesmanCatalogue from './pages/salesman/Catalogue';
import OrderHistory from './pages/salesman/OrderHistory';

// Picker pages
import PickerDashboard from './pages/picker/Dashboard';
import PickEntry from './pages/picker/PickEntry';

// Manager pages
import ManagerDashboard from './pages/manager/Dashboard';
import Reports from './pages/manager/Reports';
import ReconciliationList from './pages/reconciliation/ReconciliationList';
import ReconciliationWorkspace from './pages/reconciliation/ReconciliationWorkspace';
import StockLedger from './pages/reconciliation/StockLedger';
import ImageLightboxProvider from './context/ImageLightboxContext';

const FactoryLogin = lazy(() => import('./pages/factory/FactoryLogin'));
const FactoryShell = lazy(() => import('./pages/factory/FactoryShell'));
const CustomerLogin = lazy(() => import('./pages/customer/CustomerLogin'));
const CustomerPortal = lazy(() => import('./pages/customer/CustomerPortal'));
const OfficeLogin = lazy(() => import('./pages/office/OfficeLogin'));
const OfficeShell = lazy(() => import('./pages/office/OfficeShell'));

const ProtectedRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-base"><Spinner size="lg" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={`/${user.role}`} replace />;
  return children;
};

const RoleRedirect = () => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={`/${user.role}`} replace />;
};

export default function App() {
  const { loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-base"><Spinner size="lg" /></div>;

  return (
    <ImageLightboxProvider>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Landing />} />
      <Route path="/factory/login" element={
        <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
          <FactoryLogin />
        </Suspense>
      } />
      <Route path="/factory/*" element={
        <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
          <FactoryShell />
        </Suspense>
      } />
      <Route path="/customer/login" element={
        <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
          <CustomerLogin />
        </Suspense>
      } />
      <Route path="/customer/*" element={
        <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
          <CustomerPortal />
        </Suspense>
      } />
      <Route path="/office/login" element={
        <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
          <OfficeLogin />
        </Suspense>
      } />
      <Route path="/office/*" element={
        <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
          <OfficeShell />
        </Suspense>
      } />

      {/* Admin */}
      <Route path="/admin" element={<ProtectedRoute roles={['admin']}><Layout /></ProtectedRoute>}>
        <Route index element={<AdminDashboard />} />
        <Route path="products" element={<ProductMaster />} />
        <Route path="product-photos" element={<ProductPhotoManager />} />
        <Route path="variants" element={<VariantManagement />} />
        <Route path="stock" element={<StockView />} />
        <Route path="stock-in" element={<StockIn />} />
        <Route path="gate-verification" element={<GateVerification />} />
        <Route path="shortages" element={<ShortageDashboard />} />
        <Route path="users" element={<UserManagement />} />
        <Route path="racks" element={<RackManagement />} />
        <Route path="reconciliations" element={<ReconciliationList />} />
        <Route path="reconciliations/:id" element={<ReconciliationWorkspace />} />
        <Route path="stock-ledger" element={<StockLedger />} />
      </Route>

      {/* Manager (also sees admin routes) */}
      <Route path="/manager" element={<ProtectedRoute roles={['manager']}><Layout /></ProtectedRoute>}>
        <Route index element={<ManagerDashboard />} />
        <Route path="reports" element={<Reports />} />
        <Route path="orders" element={<OrderHistory />} />
        <Route path="shortages" element={<ShortageDashboard />} />
        <Route path="stock" element={<StockView />} />
        <Route path="reconciliations" element={<ReconciliationList />} />
        <Route path="reconciliations/:id" element={<ReconciliationWorkspace />} />
        <Route path="stock-ledger" element={<StockLedger />} />
      </Route>

      {/* Salesman */}
      <Route path="/salesman" element={<ProtectedRoute roles={['salesman']}><Layout /></ProtectedRoute>}>
        <Route index element={<SalesmanDashboard />} />
        <Route path="new-order" element={<NewOrder />} />
        <Route path="catalogue" element={<SalesmanCatalogue />} />
        <Route path="orders" element={<OrderHistory />} />
      </Route>

      {/* Picker */}
      <Route path="/picker" element={<ProtectedRoute roles={['picker']}><Layout /></ProtectedRoute>}>
        <Route index element={<PickerDashboard />} />
        <Route path="pick/:orderId" element={<PickEntry />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ImageLightboxProvider>
  );
}
