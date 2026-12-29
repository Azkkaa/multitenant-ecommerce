import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { TenantProvider } from './context/TenantContext.jsx';
import { CustomerAuthProvider } from './context/CustomerAuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import Layout from './components/Layout.jsx';
import HomePage from './pages/HomePage.jsx';
import ProductDetailPage from './pages/ProductDetailPage.jsx';
import Checkout from './pages/Checkout.jsx';
import CustomerLogin from './pages/CustomerLogin.jsx';
import CustomerRegister from './pages/CustomerRegister.jsx';
import CustomerProfile from './pages/CustomerProfile.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import Orders from './pages/Orders.jsx';
import TrackOrder from './pages/TrackOrder.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

export default function App() {
  return (
    <TenantProvider>
      <CustomerAuthProvider>
        <CartProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Layout />}>
                <Route index element={<HomePage />} />
                <Route path="product/:id" element={<ProductDetailPage />} />
                <Route path="checkout" element={<Checkout />} />
                <Route path="login" element={<CustomerLogin />} />
                <Route path="register" element={<CustomerRegister />} />
                <Route path="profile" element={<CustomerProfile />} />
                <Route path="verif/:uniq_code" element={<VerifyEmail />} />
                <Route path="orders" element={<Orders />} />
                <Route path="track" element={<TrackOrder />} />
                <Route path="track/:orderCode" element={<TrackOrder />} />
                <Route path="*" element={<NotFoundPage isStoreNotFound={false} />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </CartProvider>
      </CustomerAuthProvider>
    </TenantProvider>
  );
}
