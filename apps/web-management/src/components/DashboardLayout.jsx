import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Store,
  ShieldCheck,
  History,
  Lock,
  CreditCard,
  LayoutDashboard,
  Building2,
  Package,
  ClipboardList,
  Truck,
  Globe,
  Settings,
  User,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function DashboardLayout({ title, headerActions = null, children }) {
  const { user, tenant, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [tenant?.logo_url]);

  const isAdmin = user?.role === 'admin';

  const brandConfig = isAdmin
    ? {
        title: 'Platform Console',
        subtitle: 'Platform Admin',
        sectionLabel: 'PLATFORM MONITORING',
        roleBadge: 'Admin',
        roleBadgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        navItems: [
          { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
          { to: '/admin/stores', label: 'Stores Directory', icon: Building2, end: false },
          { to: '/admin/plans', label: 'Subscription Plans', icon: CreditCard, end: false },
          { to: '/admin/reserved-subdomains', label: 'Reserved Subdomains', icon: Lock, end: false },
          { to: '/admin/audit-logs', label: 'Audit Logs', icon: History, end: false }
        ]
      }
    : {
        title: tenant?.store_name || 'Merchant Store',
        subtitle: 'Merchant Portal',
        sectionLabel: 'STORE MANAGEMENT',
        roleBadge: 'Merchant',
        roleBadgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        navItems: [
          { to: '/merchant', label: 'Overview', icon: LayoutDashboard, end: true },
          { to: '/merchant/orders', label: 'Orders', icon: ClipboardList, end: false },
          { to: '/merchant/products', label: 'Products', icon: Package, end: false },
          { to: '/merchant/shipping', label: 'Shipping', icon: Truck, end: false },
          { to: '/merchant/domain', label: 'Custom Domain', icon: Globe, end: false },
          { to: '/merchant/billing', label: 'Billing & Subscription', icon: CreditCard, end: false },
          { to: '/merchant/settings', label: 'Store Settings', icon: Settings, end: false },
          { to: '/merchant/profile', label: 'Profile', icon: User, end: false }
        ]
      };

  const handleSignOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const displayName = user?.fullName || user?.email || 'Account';

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200">
        {!isAdmin && tenant?.logo_url && !logoFailed ? (
          <img
            src={tenant.logo_url}
            alt={brandConfig.title}
            onError={() => setLogoFailed(true)}
            className="w-9 h-9 rounded-xl object-cover border border-slate-200 flex-shrink-0"
          />
        ) : (
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-xs flex-shrink-0 bg-indigo-600"
            style={!isAdmin && tenant?.theme_color ? { backgroundColor: tenant.theme_color } : undefined}
          >
            {isAdmin ? <ShieldCheck className="w-5 h-5" /> : <Store className="w-5 h-5" />}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 truncate">{brandConfig.title}</p>
          <p className="text-[11px] text-slate-500 truncate">{brandConfig.subtitle}</p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-4 space-y-1">
        <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {brandConfig.sectionLabel}
        </div>
        {brandConfig.navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Profile Card & Single Sign Out Button */}
      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] text-slate-400 font-medium">Signed in</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${brandConfig.roleBadgeClass}`}
            >
              {brandConfig.roleBadge}
            </span>
          </div>
          <p className="text-xs font-semibold text-slate-800 truncate">{displayName}</p>
          {user?.fullName && user?.email && (
            <p className="text-[11px] text-slate-500 truncate mt-0.5">{user.email}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/60 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-full bg-white h-full shadow-xl flex flex-col">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Topbar (No duplicate logout button) */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{title}</h1>
          </div>

          {headerActions && <div className="flex items-center gap-2.5 flex-shrink-0">{headerActions}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
