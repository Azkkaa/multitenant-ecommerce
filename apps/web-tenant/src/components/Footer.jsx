import React from 'react';
import { Store, MessageCircle, Mail } from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';

function normalizeWhatsAppPhone(phone) {
  if (!phone || typeof phone !== 'string') return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

export default function Footer() {
  const { tenant } = useTenant();

  if (!tenant) return null;

  const contactEmail = tenant.contact?.email || null;
  const contactPhone = tenant.contact?.phone || null;
  const whatsappNumber = normalizeWhatsAppPhone(contactPhone);
  const hasContact = Boolean(contactEmail || whatsappNumber);

  return (
    <footer className="mt-auto bg-[var(--surface-tint)] border-t border-[var(--border-tint)] transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex flex-col md:flex-row items-start justify-between gap-8">
          {/* Authentic Merchant Brand & Brief Description */}
          <div className="max-w-md">
            <div className="flex items-center gap-3">
              {tenant.logoUrl ? (
                <img
                  src={tenant.logoUrl}
                  alt={tenant.storeName}
                  className="w-8 h-8 rounded-lg object-cover border border-[var(--border-tint)] shadow-2xs"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-[var(--color-primary)] text-white flex items-center justify-center shadow-2xs">
                  <Store className="w-4 h-4" />
                </div>
              )}
              <span className="text-base font-bold text-slate-900 leading-tight">
                {tenant.storeName}
              </span>
            </div>

            {tenant.tagline && (
              <p className="mt-2.5 text-xs text-slate-600 leading-relaxed">{tenant.tagline}</p>
            )}
          </div>

          {/* Verified Merchant Contact Section */}
          {hasContact && (
            <div className="space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Hubungi Toko
              </h2>
              <div className="flex flex-col gap-2 text-xs">
                {whatsappNumber && (
                  <a
                    href={`https://wa.me/${whatsappNumber}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 text-slate-700 hover:text-[var(--color-primary)] transition-colors font-medium"
                  >
                    <span className="w-7 h-7 rounded-lg bg-white border border-[var(--border-tint)] text-emerald-600 flex items-center justify-center flex-shrink-0 shadow-2xs">
                      <MessageCircle className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono">{contactPhone}</span>
                  </a>
                )}

                {contactEmail && (
                  <a
                    href={`mailto:${contactEmail}`}
                    className="inline-flex items-center gap-2 text-slate-700 hover:text-[var(--color-primary)] transition-colors font-medium"
                  >
                    <span className="w-7 h-7 rounded-lg bg-white border border-[var(--border-tint)] text-[var(--color-primary)] flex items-center justify-center flex-shrink-0 shadow-2xs">
                      <Mail className="w-3.5 h-3.5" />
                    </span>
                    <span>{contactEmail}</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Clean Authentic Copyright Notice */}
        <div className="mt-8 pt-6 border-t border-[var(--border-tint)] text-xs text-slate-500">
          <p>&copy; 2026 {tenant.storeName}. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
