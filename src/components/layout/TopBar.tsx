import { LogOut, Menu, Shield, Wifi, WifiOff } from 'lucide-react';
import type { FocusTraceUser, NavSection } from '../../types/focustrace';
import { NAV_ITEMS } from './Sidebar';

export function TopBar({
  user,
  activeSection,
  syncStatus,
  syncLatencyMs,
  offlineQueueCount,
  onOpenMobileMenu,
  onTriggerQuickGuard,
  onSignOut,
}: {
  user: FocusTraceUser;
  activeSection: NavSection;
  syncStatus: 'connected' | 'reconnecting' | 'disconnected';
  syncLatencyMs: number | null;
  offlineQueueCount: number;
  onOpenMobileMenu: () => void;
  onTriggerQuickGuard: () => void;
  onSignOut: () => void;
}) {
  const sectionLabel = NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Dashboard';

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-800/90 bg-[#0B0F19] px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 text-[#9CA3AF] hover:text-white lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-semibold text-[#F9FAFB] truncate">{sectionLabel}</span>
          <span aria-hidden="true" className="hidden sm:inline text-[#4B5563]">/</span>
          <span className="hidden sm:inline text-xs text-[#9CA3AF] whitespace-nowrap">
            {syncStatus === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 text-[#10B981]">
                <Wifi className="h-3.5 w-3.5" />
                <span>Synced{syncLatencyMs ? ` · ${syncLatencyMs}ms` : ''}</span>
              </span>
            ) : syncStatus === 'reconnecting' ? (
              <span className="text-[#F59E0B]">Reconnecting...</span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[#F59E0B]">
                <WifiOff className="h-3.5 w-3.5" />
                <span>Offline{offlineQueueCount > 0 ? ` · ${offlineQueueCount} queued` : ''}</span>
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onTriggerQuickGuard}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
        >
          <Shield className="h-3.5 w-3.5" />
          <span>Test App Guard</span>
        </button>

        <div className="hidden md:flex items-center gap-2.5 pl-2 border-l border-slate-800">
          {user.profile?.photoUrl ? (
            <img
              src={user.profile.photoUrl}
              alt={user.profile.displayName}
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-white">
              {(user.profile?.displayName || user.email).slice(0, 1).toUpperCase()}
            </div>
          )}
          <span className="max-w-[140px] truncate text-xs text-[#D1D5DB]">
            {user.profile?.displayName || user.email}
          </span>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-800 px-3 text-xs text-[#9CA3AF] hover:border-slate-700 hover:text-white whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
}
