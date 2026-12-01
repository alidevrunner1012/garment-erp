import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/common/Layout';
import Spinner from './components/common/Spinner';
import ImageLightboxProvider from './context/ImageLightboxContext';

const Login = lazy(() => import('./pages/Login'));
const Landing = lazy(() => import('./pages/Landing'));
const FactoryLogin = lazy(() => import('./pages/factory/FactoryLogin'));
const FactoryShell = lazy(() => import('./pages/factory/FactoryShell'));
const FactoryDashboard = lazy(() => import('./pages/factory/FactoryDashboard'));
const FactoryF1Workspace = lazy(() => import('./pages/factory/FactoryF1Workspace'));
const FactoryMaterialsWorkspace = lazy(() => import('./pages/factory/FactoryMaterialsWorkspace'));
const FactoryLabWorkspace = lazy(() => import('./pages/factory/FactoryLabWorkspace'));
const FactoryCuttingWorkspace = lazy(() => import('./pages/factory/FactoryCuttingWorkspace'));
const CustomerLogin = lazy(() => import('./pages/customer/CustomerLogin'));
const CustomerResetPassword = lazy(() => import('./pages/customer/CustomerResetPassword'));
const CustomerPortal = lazy(() => import('./pages/customer/CustomerPortal'));
const OfficeLogin = lazy(() => import('./pages/office/OfficeLogin'));
const OfficeShell = lazy(() => import('./pages/office/OfficeShell'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const ProductMaster = lazy(() => import('./pages/admin/ProductMaster'));
const VariantManagement = lazy(() => import('./pages/admin/VariantManagement'));
const StockView = lazy(() => import('./pages/admin/StockView'));
const ShortageDashboard = lazy(() => import('./pages/admin/ShortageDashboard'));
const UserManagement = lazy(() => import('./pages/admin/UserManagement'));
const CustomerAccounts = lazy(() => import('./pages/admin/CustomerAccounts'));
const WarehouseShipments = lazy(() => import('./pages/admin/WarehouseShipments'));
const RackManagement = lazy(() => import('./pages/admin/RackManagement'));
const GateVerification = lazy(() => import('./pages/admin/GateVerification'));
const StockIn = lazy(() => import('./pages/admin/StockIn'));
const ProductPhotoManager = lazy(() => import('./pages/admin/ProductPhotoManager'));
const SalesmanDashboard = lazy(() => import('./pages/salesman/Dashboard'));
const NewOrder = lazy(() => import('./pages/salesman/NewOrder'));
const SalesmanCatalogue = lazy(() => import('./pages/salesman/Catalogue'));
const OrderHistory = lazy(() => import('./pages/salesman/OrderHistory'));
const PickerDashboard = lazy(() => import('./pages/picker/Dashboard'));
const PickEntry = lazy(() => import('./pages/picker/PickEntry'));
const ManagerDashboard = lazy(() => import('./pages/manager/Dashboard'));
const Reports = lazy(() => import('./pages/manager/Reports'));
const ReconciliationList = lazy(() => import('./pages/reconciliation/ReconciliationList'));
const ReconciliationWorkspace = lazy(() => import('./pages/reconciliation/ReconciliationWorkspace'));
const StockLedger = lazy(() => import('./pages/reconciliation/StockLedger'));
let LocalControlPanel = null;
if (import.meta.env.DEV) {
  LocalControlPanel = lazy(() => import('./pages/dev/LocalControlPanel'));
}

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
    <Suspense fallback={<div className="min-h-screen bg-base flex items-center justify-center"><Spinner /></div>}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<Landing />} />
      <Route path="/factory/login" element={<FactoryLogin />} />
      <Route path="/factory" element={<FactoryShell />}>
        <Route index element={<FactoryDashboard />} />
        <Route path="masters" element={<FactoryF1Workspace />} />
        <Route path="buyer-po" element={<FactoryF1Workspace />} />
        <Route path="planning" element={<FactoryF1Workspace />} />
        <Route path="materials" element={<FactoryMaterialsWorkspace />} />
        <Route path="lab" element={<FactoryLabWorkspace />} />
        <Route path="cutting" element={<FactoryCuttingWorkspace />} />
      </Route>
      <Route path="/customer/login" element={<CustomerLogin />} />
      <Route path="/customer/reset" element={<CustomerResetPassword />} />
      <Route path="/customer/*" element={<CustomerPortal />} />
      <Route path="/office/login" element={<OfficeLogin />} />
      <Route path="/office/*" element={<OfficeShell />} />
      {import.meta.env.DEV && LocalControlPanel && (
        <>
          <Route path="/dev" element={<LocalControlPanel />} />
          <Route path="/dev/outbox" element={<LocalControlPanel />} />
        </>
      )}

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
        <Route path="customer-accounts" element={<CustomerAccounts />} />
        <Route path="shipments" element={<WarehouseShipments />} />
        <Route path="racks" element={<RackManagement />} />
        <Route path="reconciliations" element={<ReconciliationList />} />
        <Route path="reconciliations/:id" element={<ReconciliationWorkspace />} />
        <Route path="stock-ledger" element={<StockLedger />} />
      </Route>

      {/* Manager (also sees admin routes) */}
      <Route path="/manager" element={<ProtectedRoute roles={['manager']}><Layout /></ProtectedRoute>}>
        <Route index element={<ManagerDashboard />} />
        <Route path="reports" element={<Reports />} />
        <Route path="customer-accounts" element={<CustomerAccounts />} />
        <Route path="shipments" element={<WarehouseShipments />} />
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
        <Route path="customer-accounts" element={<CustomerAccounts />} />
      </Route>

      {/* Picker */}
      <Route path="/picker" element={<ProtectedRoute roles={['picker']}><Layout /></ProtectedRoute>}>
        <Route index element={<PickerDashboard />} />
        <Route path="pick/:orderId" element={<PickEntry />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
    </ImageLightboxProvider>
  );
}
