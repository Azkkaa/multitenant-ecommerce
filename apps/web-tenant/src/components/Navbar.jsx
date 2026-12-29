import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, Store, LogIn, LogOut, Package, Search } from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { getGuestOrderCodes } from '../lib/guestOrders.js';

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Navbar() {
  const { tenant } = useTenant();
  const { totalItems, openCart } = useCart();
  const { customer, authLoading, logout } = useCustomerAuth();
  const [guestOrderCount, setGuestOrderCount] = useState(() => getGuestOrderCodes().length);

  useEffect(() => {
    const syncGuestOrders = () => setGuestOrderCount(getGuestOrderCodes().length);
    window.addEventListener('guest-orders-updated', syncGuestOrders);
    window.addEventListener('storage', syncGuestOrders);
    return () => {
      window.removeEventListener('guest-orders-updated', syncGuestOrders);
      window.removeEventListener('storage', syncGuestOrders);
    };
  }, []);

  if (!tenant) {
    return null;
  }

  const displayName = customer?.fullName || customer?.email || 'Customer';
  const needsVerification = Boolean(
    customer && (!customer.emailVerified || !customer.phoneVerified)
  );

  return (
    <div className="sticky top-0 z-40 transition-colors duration-300">
      {/* Top Store Announcement Bar (Authentic Indonesian Merchant Notice) */}
      <div className="bg-[var(--color-primary)] text-white text-xs font-medium py-2 px-4 text-center tracking-wide">
        Selamat datang di {tenant.storeName} &mdash; Pengiriman cepat &amp; aman ke seluruh Indonesia
      </div>

      {/* Main Navbar */}
      <header className="bg-white/90 backdrop-blur-md border-b border-[var(--border-tint)] shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-3">
            {/* Authentic Merchant Brand (Logo & Name) */}
            <Link to="/" className="flex items-center gap-3 group min-w-0">
              {tenant.logoUrl ? (
                <img
                  src={tenant.logoUrl}
                  alt={tenant.storeName}
                  className="w-10 h-10 rounded-xl object-cover ring-2 ring-[var(--border-tint)] group-hover:scale-105 transition-transform flex-shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-[var(--color-primary)] flex items-center justify-center text-white shadow-xs flex-shrink-0">
                  <Store className="w-5 h-5" />
                </div>
              )}
              <span className="font-bold text-base sm:text-lg text-slate-900 group-hover:text-[var(--color-primary)] transition-colors leading-tight truncate">
                {tenant.storeName}
              </span>
            </Link>

            {/* Navigation, Customer Auth & Tinted Cart Button */}
            <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
              <Link
                to="/"
                className="hidden md:inline-block text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors px-2 py-1.5"
              >
                Catalog
              </Link>

              <Link
                to="/track"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-[var(--color-primary)] hover:bg-[var(--surface-tint)] transition-colors"
              >
                <Search className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span className="hidden sm:inline">Lacak Pesanan</span>
              </Link>

              {!authLoading &&
                (customer ? (
                  <>
                    <Link
                      to="/orders"
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-[var(--color-primary)] hover:bg-[var(--surface-tint)] transition-colors"
                    >
                      <Package className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                      <span className="hidden sm:inline">My Orders</span>
                    </Link>

                    <Link
                      to="/profile"
                      className="inline-flex items-center gap-2 pl-1.5 pr-2 sm:pr-3 py-1 rounded-full bg-[var(--surface-tint)] hover:bg-[var(--surface-tint-strong)] border border-[var(--border-tint)] transition-colors"
                      title={
                        needsVerification
                          ? `${displayName} — Account verification pending`
                          : `${displayName} — Profile`
                      }
                    >
                      <span className="relative w-6 h-6 rounded-full bg-[var(--color-primary)] text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                        {getInitials(customer.fullName, customer.email)}
                        {needsVerification && (
                          <span
                            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white"
                            aria-label="Verification pending"
                          />
                        )}
                      </span>
                      <span className="hidden md:inline text-xs font-semibold text-slate-800 max-w-[110px] truncate">
                        {displayName}
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={logout}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      aria-label="Sign out"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Sign Out</span>
                    </button>
                  </>
                ) : (
                  <>
                    {guestOrderCount > 0 && (
                      <Link
                        to="/orders"
                        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 hover:text-[var(--color-primary)] hover:bg-[var(--surface-tint)] transition-colors"
                      >
                        <Package className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span className="hidden sm:inline">Orders ({guestOrderCount})</span>
                      </Link>
                    )}

                    <Link
                      to="/login"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] hover:text-[var(--color-primary)] transition-colors shadow-2xs"
                    >
                      <LogIn className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                      <span>Sign In</span>
                    </Link>
                  </>
                ))}

              {/* Tinted Pill Cart Button */}
              <button
                type="button"
                onClick={openCart}
                className="relative flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl text-sm font-semibold bg-[var(--surface-tint)] text-slate-800 hover:bg-[var(--surface-tint-strong)] active:scale-95 transition-all border border-[var(--border-tint)] shadow-2xs"
                aria-label={`Shopping cart with ${totalItems} items`}
              >
                <ShoppingBag className="w-4 h-4 text-[var(--color-primary)]" />
                <span className="hidden sm:inline">Cart</span>
                {totalItems > 0 && (
                  <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 text-xs font-bold text-white rounded-full bg-[var(--color-primary)] shadow-xs transition-transform animate-in zoom-in-50 duration-150">
                    {totalItems}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </header>
    </div>
  );
}
