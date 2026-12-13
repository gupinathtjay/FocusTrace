import { X } from 'lucide-react';
import type { NavSection } from '../../types/focustrace';
import { NAV_ITEMS } from './Sidebar';

export function MobileNav({
  open,
  active,
  isAdmin,
  onSelect,
  onClose,
}: {
  open: boolean;
  active: NavSection;
  isAdmin: boolean;
  onSelect: (id: NavSection) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
      <div className="fixed inset-0 bg-black/70" onClick={onClose} />
      <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#0B0F19] border-r border-slate-800">
        <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800">
          <span className="font-display text-lg font-bold text-[#F9FAFB]">FocusTrace</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.filter((i) => !i.adminOnly || isAdmin).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onClose();
              }}
              className={`flex w-full items-center rounded-lg px-3 py-3 text-left text-sm min-h-[44px] ${
                active === item.id
                  ? 'bg-[#3B82F6]/20 text-white font-medium'
                  : 'text-[#9CA3AF] hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
