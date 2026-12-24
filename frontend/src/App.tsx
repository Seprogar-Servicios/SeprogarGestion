import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Provider } from 'react-redux';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import ConfirmDialogHost from './components/common/ConfirmDialogHost';
import AppErrorBoundary from './components/common/AppErrorBoundary';
import { lazyWithRetry as lazy } from './utils/lazyWithRetry';
import { store } from './store';
import Login from './components/auth/Login';
import Register from './components/auth/Register';
import Layout from './components/layout/Layout';
import ProtectedRoute from './components/common/ProtectedRoute';
import './App.css';

// Code-splitting por ruta: reduce drásticamente el JS inicial en celulares (técnicos) y PC
const Dashboard = lazy(() => import('./components/dashboard/Dashboard'));
const TaskList = lazy(() => import('./components/tasks/TaskList'));
const TaskCalendar = lazy(() => import('./components/tasks/TaskCalendar'));
const TaskDetails = lazy(() => import('./components/tasks/TaskDetails'));
const UserManagement = lazy(() => import('./components/admin/UserManagement'));
const SpecialtyManagement = lazy(() => import('./components/admin/SpecialtyManagement'));
const ProveedorManagement = lazy(() => import('./components/admin/ProveedorManagement'));
const TareaConsorcioManagement = lazy(() => import('./components/admin/TareaConsorcioManagement'));
const ConsorcioDashboard = lazy(() => import('./components/admin/ConsorcioDashboard'));
const TareaConsorcioDetails = lazy(() => import('./components/consorcio/TareaConsorcioDetails'));
const DataImportExport = lazy(() => import('./components/admin/DataImportExport'));
const Liquidaciones = lazy(() => import('./components/admin/Liquidaciones'));
const LiveMap = lazy(() => import('./components/admin/LiveMap'));
const DayMap = lazy(() => import('./components/admin/DayMap'));
const TecnicoRecommendPage = lazy(() => import('./components/admin/TecnicoRecommendPage'));
const TecnicoTasksPage = lazy(() => import('./components/admin/TecnicoTasksPage'));
const AvisosManagement = lazy(() => import('./components/admin/AvisosManagement'));
const ReclamosManagement = lazy(() => import('./components/admin/ReclamosManagement'));
const CatalogoHub = lazy(() => import('./components/admin/CatalogoHub'));
const PagosHub = lazy(() => import('./components/admin/PagosHub'));
const ProfilePage = lazy(() => import('./components/user/ProfilePage'));
const Analytics = lazy(() => import('./components/analytics/Analytics'));
const RecibosAdmin = lazy(() => import('./components/recibos/admin/RecibosAdmin'));
const TecnicoTareasConsorcio = lazy(() => import('./components/tecnico/TareasConsorcio'));
const TecnicoDashboard = lazy(() => import('./components/tecnico/Dashboard'));
const MisFinanzasHub = lazy(() => import('./components/tecnico/MisFinanzasHub'));
const AdminConsorcioDashboard = lazy(() => import('./components/adminConsorcio/Dashboard'));
const AdminConsorcioTareasManagement = lazy(() => import('./components/adminConsorcio/TareasManagement'));
const AdminConsorcioCalendar = lazy(() => import('./components/adminConsorcio/Calendar'));
const AdminConsorcioAnalytics = lazy(() => import('./components/adminConsorcio/Analytics'));
const Legales = lazy(() => import('./components/Legales'));

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[40vh]">
    <div className="animate-spin rounded-full h-9 w-9 border-2 border-blue-500 border-t-transparent" />
  </div>
);

// Componente que envuelve las rutas para manejar la URL oculta
const AppRoutes = () => {
  const location = useLocation();
  return (
    <AppErrorBoundary resetKey={location.pathname}>
    <Suspense fallback={<PageLoader />}>
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      
      {/* Protected routes */}
      <Route path="/" element={
        <ProtectedRoute>
          <Layout />
        </ProtectedRoute>
      }>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="tasks" element={<TaskList />} />
        <Route path="tasks/:id" element={<TaskDetails />} />
        <Route path="calendar" element={<TaskCalendar />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="legales" element={<Legales />} />
        <Route path="mis-recibos" element={<Navigate to="/tecnico/finanzas?tab=recibos" replace />} />
        <Route path="tecnico/tareas-consorcio" element={
          <ProtectedRoute requiredRole="usuario">
            <TecnicoTareasConsorcio />
          </ProtectedRoute>
        } />
        <Route path="tecnico/dashboard" element={
          <ProtectedRoute requiredRole="usuario">
            <TecnicoDashboard />
          </ProtectedRoute>
        } />
        <Route path="tecnico/finanzas" element={
          <ProtectedRoute requiredRole="usuario">
            <MisFinanzasHub />
          </ProtectedRoute>
        } />
        <Route path="tecnico/liquidaciones" element={<Navigate to="/tecnico/finanzas" replace />} />
        <Route path="tecnico/pagos" element={<Navigate to="/tecnico/finanzas?tab=pagos" replace />} />
        <Route path="/admin/motivos-pago" element={<Navigate to="/admin/pagos-manuales?tab=motivos" replace />} />
        <Route path="/admin/pagos-manuales" element={
          <ProtectedRoute requiredRole="admin">
            <PagosHub />
          </ProtectedRoute>
        } />
        <Route path="/admin/users" element={
          <ProtectedRoute requiredRole="admin">
            <UserManagement />
          </ProtectedRoute>
        } />
        <Route path="/admin/specialties" element={
          <ProtectedRoute requiredRole="admin">
            <SpecialtyManagement />
          </ProtectedRoute>
        } />
        <Route path="/admin/proveedores" element={
          <ProtectedRoute requiredRole="admin">
            <ProveedorManagement />
          </ProtectedRoute>
        } />
        <Route path="/admin/consorcio-dashboard" element={
          <ProtectedRoute requiredRole="admin">
            <ConsorcioDashboard />
          </ProtectedRoute>
        } />
        <Route path="/admin/tareas-consorcio" element={
          <ProtectedRoute requiredRole="admin">
            <TareaConsorcioManagement />
          </ProtectedRoute>
        } />
        <Route path="/admin/tareas-consorcio/:id" element={
          <ProtectedRoute requiredRole="admin">
            <TareaConsorcioDetails />
          </ProtectedRoute>
        } />
        <Route path="/admin/importar-exportar" element={
          <ProtectedRoute requiredRole="admin">
            <DataImportExport />
          </ProtectedRoute>
        } />
        <Route path="/admin/recibos" element={
          <ProtectedRoute requiredRole="admin">
            <RecibosAdmin />
          </ProtectedRoute>
        } />
        <Route path="/admin/analytics" element={
          <ProtectedRoute requiredRole="admin">
            <Analytics />
          </ProtectedRoute>
        } />
        <Route path="/admin/reclamos" element={
          <ProtectedRoute requiredRole="admin">
            <ReclamosManagement />
          </ProtectedRoute>
        } />
        <Route
          path="/admin/analytics-consorcio"
          element={<Navigate to="/admin/analytics?tab=consorcio" replace />}
        />
        <Route path="/admin/catalogo" element={
          <ProtectedRoute requiredRole="admin">
            <CatalogoHub />
          </ProtectedRoute>
        } />
        <Route path="/admin/materiales" element={<Navigate to="/admin/catalogo" replace />} />
        <Route
          path="/admin/categorias-materiales"
          element={<Navigate to="/admin/catalogo?tab=categorias" replace />}
        />
        <Route path="/admin/liquidaciones" element={
          <ProtectedRoute requiredRole="admin">
            <Liquidaciones />
          </ProtectedRoute>
        } />
        <Route path="/admin/mapa-vivo" element={
          <ProtectedRoute requiredRole="admin">
            <LiveMap />
          </ProtectedRoute>
        } />
        <Route path="/admin/mapa-dia" element={
          <ProtectedRoute requiredRole="admin">
            <DayMap />
          </ProtectedRoute>
        } />
        <Route path="/admin/avisos" element={
          <ProtectedRoute requiredRole="admin">
            <AvisosManagement />
          </ProtectedRoute>
        } />
        <Route path="/admin/recomendar-tecnico" element={
          <ProtectedRoute requiredRole="admin">
            <TecnicoRecommendPage />
          </ProtectedRoute>
        } />
        <Route path="/admin/tecnicos" element={
          <ProtectedRoute requiredRole="admin">
            <TecnicoTasksPage />
          </ProtectedRoute>
        } />

        {/* Rutas específicas para AdminConsorcio */}
        <Route path="/adminConsorcio/dashboard" element={
          <ProtectedRoute requiredRole="adminConsorcio">
            <AdminConsorcioDashboard />
          </ProtectedRoute>
        } />
        <Route path="/adminConsorcio/tareas" element={
          <ProtectedRoute requiredRole="adminConsorcio">
            <AdminConsorcioTareasManagement />
          </ProtectedRoute>
        } />
        <Route path="/adminConsorcio/tareas/:id" element={
          <ProtectedRoute requiredRole={['adminConsorcio', 'admin']}>
            <TareaConsorcioDetails />
          </ProtectedRoute>
        } />
        <Route path="/adminConsorcio/calendario" element={
          <ProtectedRoute requiredRole="adminConsorcio">
            <AdminConsorcioCalendar />
          </ProtectedRoute>
        } />
        <Route path="/adminConsorcio/analytics" element={
          <ProtectedRoute requiredRole="adminConsorcio">
            <AdminConsorcioAnalytics />
          </ProtectedRoute>
        } />
        <Route path="/adminConsorcio/profile" element={<Navigate to="/profile" replace />} />
      </Route>

      {/* Catch all route */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
    </Suspense>
    </AppErrorBoundary>
  );
};

function App() {
  return (
    <Provider store={store}>
      <Router 
        basename="/"
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true
        }}
      >
        <div className="App">
        <ConfirmDialogHost />
        <ToastContainer 
            position="top-right"
            autoClose={5000}
            hideProgressBar={false}
            newestOnTop={false}
            closeOnClick
            rtl={false}
            pauseOnFocusLoss
            draggable
            pauseOnHover
            theme="dark"
            toastClassName="!bg-gray-800 !rounded-lg !shadow-lg !mb-3 !font-sans !p-0"
            bodyClassName="!p-0 !m-0"
            progressClassName="!bg-blue-500"
          />
          <AppRoutes />
        </div>
      </Router>
    </Provider>
  );
}

export default App;
