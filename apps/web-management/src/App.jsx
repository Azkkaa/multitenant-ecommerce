import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import MerchantDashboard from './pages/merchant/MerchantDashboard.jsx';
import Orders from './pages/merchant/Orders.jsx';
import Products from './pages/merchant/Products.jsx';
import MerchantShipping from './pages/merchant/MerchantShipping.jsx';
import CustomDomain from './pages/merchant/CustomDomain.jsx';
import MerchantBilling from './pages/merchant/MerchantBilling.jsx';
import StoreSettings from './pages/merchant/StoreSettings.jsx';
import MerchantProfile from './pages/merchant/MerchantProfile.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import AdminStores from './pages/admin/AdminStores.jsx';
import AdminPlans from './pages/admin/AdminPlans.jsx';
import AdminReservedSubdomains from './pages/admin/AdminReservedSubdomains.jsx';
import AdminAuditLogs from './pages/admin/AdminAuditLogs.jsx';
import { getRoleHomePath } from './lib/roles.js';

function HomeRedirect() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin" />
          <p className="text-xs font-medium text-slate-500">Loading portal...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getRoleHomePath(user.role)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/dashboard" element={<HomeRedirect />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verif/:uniq_code" element={<VerifyEmail />} />
          <Route
            path="/merchant"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <MerchantDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/orders"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <Orders />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/products"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <Products />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/shipping"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <MerchantShipping />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/domain"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <CustomDomain />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/billing"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <MerchantBilling />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/settings"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <StoreSettings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/merchant/profile"
            element={
              <ProtectedRoute allowedRoles={['merchant']}>
                <MerchantProfile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/stores"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminStores />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/plans"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminPlans />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/reserved-subdomains"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminReservedSubdomains />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminAuditLogs />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
