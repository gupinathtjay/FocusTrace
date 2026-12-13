import {
  Activity,
  AppWindow,
  Award,
  BarChart3,
  Bell,
  Bot,
  CheckSquare,
  Clock,
  Cpu,
  Globe,
  Laptop,
  LayoutDashboard,
  Network,
  Settings,
  ShieldAlert,
  Timer,
  TrendingUp,
} from 'lucide-react';
import type { NavSection } from '../../types/focustrace';

export interface NavItem {
  id: NavSection;
  label: string;
  group: 'Core' | 'Intelligence' | 'System';
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Core' },
  { id: 'tasks', label: 'Task Manager', group: 'Core' },
  { id: 'study', label: 'Study Planner', group: 'Core' },
  { id: 'activity', label: 'Activity Monitoring', group: 'Core' },
  { id: 'applications', label: 'Application Usage', group: 'Core' },
  { id: 'websites', label: 'Website Usage', group: 'Core' },
  { id: 'routine', label: 'Daily Routine', group: 'Core' },
  { id: 'astar', label: 'A* Schedule Optimizer', group: 'Intelligence' },
  { id: 'aostar', label: 'AO* Strategy Planner', group: 'Intelligence' },
  { id: 'assistant', label: 'Productivity Assistant', group: 'Intelligence' },
  { id: 'discipline', label: 'Discipline Score', group: 'Intelligence' },
  { id: 'effectiveness', label: 'Intervention Analytics', group: 'Intelligence' },
  { id: 'reports', label: 'Reports & Analytics', group: 'Intelligence' },
  { id: 'notifications', label: 'Notifications & Guard', group: 'System' },
  { id: 'devices', label: 'Connected Devices', group: 'System' },
  { id: 'settings', label: 'Settings', group: 'System' },
  { id: 'admin', label: 'Admin Panel', group: 'System', adminOnly: true },
];

function renderNavIcon(id: NavSection) {
  const cls = 'h-4 w-4 shrink-0';
  switch (id) {
    case 'dashboard':
      return <LayoutDashboard className={cls} />;
    case 'activity':
      return <Activity className={cls} />;
    case 'applications':
      return <AppWindow className={cls} />;
    case 'websites':
      return <Globe className={cls} />;
    case 'routine':
      return <Clock className={cls} />;
    case 'tasks':
      return <CheckSquare className={cls} />;
    case 'study':
      return <Timer className={cls} />;
    case 'astar':
      return <Cpu className={cls} />;
    case 'aostar':
      return <Network className={cls} />;
    case 'assistant':
      return <Bot className={cls} />;
    case 'discipline':
      return <Award className={cls} />;
    case 'effectiveness':
      return <TrendingUp className={cls} />;
    case 'reports':
      return <BarChart3 className={cls} />;
    case 'notifications':
      return <Bell className={cls} />;
    case 'devices':
      return <Laptop className={cls} />;
    case 'settings':
      return <Settings className={cls} />;
    case 'admin':
      return <ShieldAlert className={cls} />;
  }
}

export function Sidebar({
  active,
  onSelect,
  isAdmin,
  unreadNotifications,
}: {
  active: NavSection;
  onSelect: (id: NavSection) => void;
  isAdmin: boolean;
  unreadNotifications: number;
}) {
  const groups: Array<'Core' | 'Intelligence' | 'System'> = ['Core', 'Intelligence', 'System'];

  return (
    <aside
      aria-label="Primary navigation"
      className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-800/90 lg:bg-[#0B0F19]"
    >
      <div className="flex h-16 items-center px-5 border-b border-slate-800/90">
        <span className="font-display text-lg font-bold tracking-tight text-[#F9FAFB] whitespace-nowrap">
          FocusTrace
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter(
            (item) => item.group === group && (!item.adminOnly || isAdmin)
          );
          if (items.length === 0) return null;
          return (
            <div key={group}>
              <div className="px-3 pb-1.5 text-xs font-medium text-[#6B7280]">{group}</div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const isActive = active === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-[#3B82F6]/15 text-[#F9FAFB] font-medium'
                            : 'text-[#9CA3AF] hover:bg-slate-800/60 hover:text-[#F9FAFB]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          {renderNavIcon(item.id)}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'notifications' && unreadNotifications > 0 && (
                          <span className="font-mono text-xs tabular-nums text-[#F59E0B]">
                            {unreadNotifications}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
