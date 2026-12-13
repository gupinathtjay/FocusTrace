import { useEffect, useState } from 'react';
import { Bell, Laptop, Plus, Shield, Trash2 } from 'lucide-react';
import { EmptyState, Panel } from '../components/common/States';
import { apiRequest } from '../services/api';
import type {
  DeviceRecord,
  FocusTraceUser,
  UserInterventionSettings,
  UserSettings,
} from '../types/focustrace';

export function NotificationsInterventionsPage({
  strictnessLevel,
  onTriggerAttempt,
  onChangeStrictness,
}: {
  strictnessLevel: 1 | 2 | 3 | 4;
  onTriggerAttempt: (appName: string, overrideHour24?: number) => Promise<void>;
  onChangeStrictness: (level: 1 | 2 | 3 | 4) => Promise<void>;
}) {
  const [selectedApp, setSelectedApp] = useState('Facebook');
  const [customApp, setCustomApp] = useState('');
  const [overrideHour, setOverrideHour] = useState<string>('');
  const [quotes, setQuotes] = useState<
    Array<{ id: string; code: string; textEn: string; textBn: string; categorySlug: string; timeframe: string }>
  >([]);
  const [totalQuotes, setTotalQuotes] = useState(0);
  const [quoteSearch, setQuoteSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [quoteLang, setQuoteLang] = useState<'en' | 'bn'>('en');
  const [customQuoteEn, setCustomQuoteEn] = useState('');
  const [notifications, setNotifications] = useState<
    Array<{ id: string; title: string; message: string; type: string; read: boolean; createdAt: string }>
  >([]);

  const loadData = async () => {
    const [qRes, nRes] = await Promise.all([
      apiRequest<{ total: number; quotes: typeof quotes }>(
        `/api/quotes?q=${encodeURIComponent(quoteSearch)}&category=${encodeURIComponent(catFilter)}&pageSize=12`
      ),
      apiRequest<{ notifications: typeof notifications }>('/api/notifications'),
    ]);
    setTotalQuotes(qRes.total);
    setQuotes(qRes.quotes);
    setNotifications(nRes.notifications);
  };

  useEffect(() => {
    loadData().catch(() => {});
  }, [quoteSearch, catFilter]);

  const handleAddCustomQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuoteEn.trim()) return;
    await apiRequest('/api/quotes/custom', {
      method: 'POST',
      body: { textEn: customQuoteEn.trim() },
    });
    setCustomQuoteEn('');
    await loadData();
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Intelligent Application-Opening Intervention Simulator"
        subtitle="Simulates native Windows Agent / Android App / Browser Extension launch events against your live task list, A*, AO*, and 250-quote engine"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label htmlFor="sim-app" className="block text-xs text-[#9CA3AF] mb-1">
              Target Distracting App
            </label>
            <select
              id="sim-app"
              value={selectedApp}
              onChange={(e) => setSelectedApp(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            >
              <option value="Facebook">Facebook</option>
              <option value="Instagram">Instagram</option>
              <option value="YouTube">YouTube</option>
              <option value="TikTok">TikTok</option>
              <option value="Custom">Custom Application...</option>
            </select>
          </div>

          {selectedApp === 'Custom' && (
            <div className="md:col-span-3">
              <label htmlFor="sim-custom" className="block text-xs text-[#9CA3AF] mb-1">
                Custom App Name
              </label>
              <input
                id="sim-custom"
                type="text"
                value={customApp}
                onChange={(e) => setCustomApp(e.target.value)}
                placeholder="e.g., Reddit"
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
              />
            </div>
          )}

          <div className="md:col-span-3">
            <label htmlFor="sim-hour" className="block text-xs text-[#9CA3AF] mb-1">
              Time Context Test (optional hour 0-23)
            </label>
            <input
              id="sim-hour"
              type="number"
              min={0}
              max={23}
              value={overrideHour}
              onChange={(e) => setOverrideHour(e.target.value)}
              placeholder="Current local time"
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() =>
                onTriggerAttempt(
                  selectedApp === 'Custom' ? customApp.trim() || 'Reddit' : selectedApp,
                  overrideHour === '' ? undefined : Number(overrideHour)
                )
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap"
            >
              <Shield className="h-4 w-4" />
              <span>Open App</span>
            </button>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-800 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#9CA3AF] mr-2">Strictness Level:</span>
          {([1, 2, 3, 4] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => onChangeStrictness(lvl)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                strictnessLevel === lvl
                  ? 'bg-[#3B82F6] text-white'
                  : 'border border-slate-700 text-[#9CA3AF] hover:text-white'
              }`}
            >
              {lvl === 1 ? '1 · Gentle' : lvl === 2 ? '2 · Moderate' : lvl === 3 ? '3 · Strict' : '4 · Deep Focus'}
            </button>
          ))}
        </div>
      </Panel>

      {/* 250-Quotation Database Explorer */}
      <Panel
        title={`Career Motivational Quotation Bank (${totalQuotes} Active)`}
        subtitle="Original bilingual English & Bengali career, time-management, and focus quotations"
        action={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setQuoteLang('en')}
              className={`rounded px-2.5 py-1 text-xs ${quoteLang === 'en' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF]'}`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setQuoteLang('bn')}
              className={`rounded px-2.5 py-1 text-xs ${quoteLang === 'bn' ? 'bg-[#3B82F6] text-white' : 'text-[#9CA3AF]'}`}
            >
              বাংলা
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <input
            type="text"
            value={quoteSearch}
            onChange={(e) => setQuoteSearch(e.target.value)}
            placeholder="Search 250+ quotations..."
            aria-label="Search quotations"
            className="rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter quotations by category"
            className="rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
          >
            <option value="">All 8 Categories</option>
            <option value="career_development">A. Career Development</option>
            <option value="time_management">B. Time Management</option>
            <option value="programming_tech">C. Programming & Technical</option>
            <option value="academic_success">D. Academic Success</option>
            <option value="long_term_goals">E. Long-Term Goals</option>
            <option value="overcoming_distractions">F. Overcoming Distractions</option>
            <option value="morning_discipline">G. Morning Discipline</option>
            <option value="evening_discipline">H. Evening Discipline</option>
          </select>
        </div>

        <ul className="divide-y divide-slate-800/80 mb-4">
          {quotes.map((q) => (
            <li key={q.id} className="py-2.5">
              <div className="text-sm text-[#F9FAFB]">“{quoteLang === 'bn' ? q.textBn : q.textEn}”</div>
              <div className="mt-1 font-mono text-xs text-[#9CA3AF]">
                {q.code} · {q.categorySlug.replace('_', ' ')} · {q.timeframe}
              </div>
            </li>
          ))}
        </ul>

        <form onSubmit={handleAddCustomQuote} className="flex gap-2 pt-3 border-t border-slate-800">
          <input
            type="text"
            value={customQuoteEn}
            onChange={(e) => setCustomQuoteEn(e.target.value)}
            placeholder="Add your own personal motivational reminder..."
            className="flex-1 rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Custom Quote</span>
          </button>
        </form>
      </Panel>

      <Panel title="Notification & Intervention Feed" subtitle="Synchronized alerts across your account">
        {notifications.length === 0 ? (
          <EmptyState
            title="No notifications yet"
            description="Trigger an application-opening check above to see real intervention records."
          />
        ) : (
          <ul className="divide-y divide-slate-800/80">
            {notifications.slice(0, 15).map((n) => (
              <li key={n.id} className="flex items-start justify-between gap-3 py-3">
                <div className="flex items-start gap-2.5">
                  <Bell className="h-4 w-4 text-[#3B82F6] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-white">{n.title}</div>
                    <p className="text-xs text-[#9CA3AF]">{n.message}</p>
                  </div>
                </div>
                <span className="font-mono text-xs text-[#6B7280] shrink-0">
                  {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function ConnectedDevicesPage({
  devices,
  onRegisterDevice,
  onRenameDevice,
  onRemoveDevice,
}: {
  devices: DeviceRecord[];
  onRegisterDevice: (payload: {
    name: string;
    deviceType: DeviceRecord['deviceType'];
    os: string;
  }) => Promise<void>;
  onRenameDevice: (id: string, name: string) => Promise<void>;
  onRemoveDevice: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [deviceType, setDeviceType] = useState<DeviceRecord['deviceType']>('WINDOWS');
  const [os, setOs] = useState('Windows 11');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onRegisterDevice({ name: name.trim(), deviceType, os });
    setName('');
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Register Cross-Device Endpoint"
        subtitle="Connect Windows PC Agent, Android UsageStats App, or Chromium Extension under your unified account"
      >
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-4">
            <label htmlFor="dev-name" className="block text-xs text-[#9CA3AF] mb-1">Device Name</label>
            <input
              id="dev-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., ThinkPad Workstation"
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="dev-type" className="block text-xs text-[#9CA3AF] mb-1">Platform</label>
            <select
              id="dev-type"
              value={deviceType}
              onChange={(e) => setDeviceType(e.target.value as DeviceRecord['deviceType'])}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            >
              <option value="WINDOWS">Windows Desktop Agent</option>
              <option value="ANDROID">Android Native App</option>
              <option value="CHROMIUM_EXTENSION">Chromium Extension</option>
              <option value="WEB">Web Browser</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="dev-os" className="block text-xs text-[#9CA3AF] mb-1">Operating System</label>
            <input
              id="dev-os"
              type="text"
              value={os}
              onChange={(e) => setOs(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap"
            >
              Register
            </button>
          </div>
        </form>
      </Panel>

      <Panel
        title="Platform Native Permission Notice"
        subtitle="Honest hardware/OS boundary disclosure"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#D1D5DB]">
          <div className="rounded-lg border border-slate-800 bg-[#080B12] p-3.5">
            <div className="font-semibold text-white mb-1">Windows Desktop Agent</div>
            <p className="text-[#9CA3AF]">
              Requires running <span className="font-mono">clients/windows_agent/focustrace_agent.py</span> locally with foreground window enumeration permissions.
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#080B12] p-3.5">
            <div className="font-semibold text-white mb-1">Android Native App</div>
            <p className="text-[#9CA3AF]">
              Requires user-granted <span className="font-mono">PACKAGE_USAGE_STATS</span> and Notification permissions in <span className="font-mono">clients/android_app/</span>.
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#080B12] p-3.5">
            <div className="font-semibold text-white mb-1">Chromium Extension</div>
            <p className="text-[#9CA3AF]">
              Load <span className="font-mono">clients/browser_extension/</span> unpacked in Chrome/Edge to monitor active tab domains &amp; block distracting URLs.
            </p>
          </div>
        </div>
      </Panel>

      <Panel title="Registered Devices" subtitle={`${devices.length} device(s) linked to your Google account`}>
        {devices.length === 0 ? (
          <EmptyState title="No devices registered" description="Register a device above to track active sessions." />
        ) : (
          <ul className="divide-y divide-slate-800/80">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-start gap-3">
                  <Laptop className="h-5 w-5 text-[#3B82F6] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-white">{d.name}</div>
                    <div className="font-mono text-xs text-[#9CA3AF]">
                      {d.deviceType} · {d.os} · Last sync {new Date(d.lastSyncAt).toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono text-xs ${
                      d.status === 'CONNECTED' ? 'text-[#10B981]' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {d.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextName = `${d.name} (Primary)`;
                      onRenameDevice(d.id, nextName);
                    }}
                    className="text-xs text-[#3B82F6] hover:underline"
                  >
                    Tag Primary
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveDevice(d.id)}
                    aria-label={`Remove device ${d.name}`}
                    className="p-1 text-[#9CA3AF] hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function SettingsPage({
  user,
  onSaveSettings,
  onSaveProfile,
}: {
  user: FocusTraceUser;
  onSaveSettings: (patch: Partial<UserSettings & UserInterventionSettings>) => Promise<void>;
  onSaveProfile: (patch: { displayName?: string; careerGoal?: string; targetSleepH?: number }) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(user.profile?.displayName || '');
  const [careerGoal, setCareerGoal] = useState(user.profile?.careerGoal || '');
  const [timezone, setTimezone] = useState(user.settings?.timezone || 'Asia/Dhaka');
  const [language, setLanguage] = useState<'en' | 'bn'>(user.settings?.language || 'en');
  const [sleepStart, setSleepStart] = useState(user.settings?.sleepWindowStart || '23:30');
  const [strictness, setStrictness] = useState<1 | 2 | 3 | 4>(
    user.interventionSettings?.strictnessLevel || 2
  );
  const [snoozeMin, setSnoozeMin] = useState(user.interventionSettings?.snoozeDurationMin || 10);
  const [blockMin, setBlockMin] = useState(user.interventionSettings?.blockDurationMin || 25);
  const [observationWindowMin, setObservationWindowMin] = useState(
    user.settings?.observationWindowMin ?? 30
  );
  const [deleteAnalyticsWithActivity, setDeleteAnalyticsWithActivity] = useState(
    user.settings?.deleteAnalyticsWithActivity ?? true
  );
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfile({ displayName, careerGoal });
    await onSaveSettings({
      timezone,
      language,
      preferredQuoteLang: language,
      sleepWindowStart: sleepStart,
      strictnessLevel: strictness,
      snoozeDurationMin: snoozeMin,
      blockDurationMin: blockMin,
      observationWindowMin,
      deleteAnalyticsWithActivity,
    });
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  return (
    <div className="space-y-6">
      <Panel title="Account, Timezone & Intervention Preferences" subtitle="Synchronized immediately across all devices">
        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-xs text-[#9CA3AF] mb-1">Display Name</label>
            <input
              id="set-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-goal" className="block text-xs text-[#9CA3AF] mb-1">Career Goal</label>
            <input
              id="set-goal"
              type="text"
              value={careerGoal}
              onChange={(e) => setCareerGoal(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-tz" className="block text-xs text-[#9CA3AF] mb-1">Timezone</label>
            <select
              id="set-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            >
              <option value="Asia/Dhaka">Asia/Dhaka (UTC+6)</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="America/Los_Angeles">America/Los_Angeles</option>
              <option value="Europe/London">Europe/London</option>
              <option value="Asia/Kolkata">Asia/Kolkata</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-lang" className="block text-xs text-[#9CA3AF] mb-1">Quotation Language</label>
            <select
              id="set-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en' | 'bn')}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            >
              <option value="en">English</option>
              <option value="bn">Bengali (বাংলা)</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-sleep" className="block text-xs text-[#9CA3AF] mb-1">Sleep Cutoff Window</label>
            <input
              id="set-sleep"
              type="time"
              value={sleepStart}
              onChange={(e) => setSleepStart(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-strict" className="block text-xs text-[#9CA3AF] mb-1">Intervention Strictness</label>
            <select
              id="set-strict"
              value={strictness}
              onChange={(e) => setStrictness(Number(e.target.value) as 1 | 2 | 3 | 4)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            >
              <option value={1}>Level 1 — Gentle</option>
              <option value={2}>Level 2 — Moderate</option>
              <option value={3}>Level 3 — Strict</option>
              <option value={4}>Level 4 — Deep Focus</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-snooze" className="block text-xs text-[#9CA3AF] mb-1">Snooze Duration (min)</label>
            <input
              id="set-snooze"
              type="number"
              min={1}
              max={120}
              value={snoozeMin}
              onChange={(e) => setSnoozeMin(Number(e.target.value) || 10)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-block" className="block text-xs text-[#9CA3AF] mb-1">Temporary Block (min)</label>
            <input
              id="set-block"
              type="number"
              min={5}
              max={240}
              value={blockMin}
              onChange={(e) => setBlockMin(Number(e.target.value) || 25)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="set-obs-win" className="block text-xs text-[#9CA3AF] mb-1">
              Outcome Observation Window (min)
            </label>
            <input
              id="set-obs-win"
              type="number"
              min={5}
              max={240}
              value={observationWindowMin}
              onChange={(e) => setObservationWindowMin(Math.max(5, Math.min(240, Number(e.target.value) || 30)))}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
            />
          </div>
          <div className="flex items-center gap-3 pt-5">
            <input
              id="set-del-analytics"
              type="checkbox"
              checked={deleteAnalyticsWithActivity}
              onChange={(e) => setDeleteAnalyticsWithActivity(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-[#080B12] accent-[#3B82F6]"
            />
            <label htmlFor="set-del-analytics" className="text-xs text-[#D1D5DB]">
              Also delete Intervention Effectiveness Analytics when clearing all activity logs
            </label>
          </div>
          <div className="md:col-span-2 flex items-center gap-4 pt-2">
            <button
              type="submit"
              className="rounded-lg bg-[#3B82F6] px-5 py-2 text-sm font-medium text-white hover:bg-blue-500"
            >
              Save Settings
            </button>
            {savedBanner && <span className="text-xs text-[#10B981]">Settings saved and synced.</span>}
          </div>
        </form>
      </Panel>
    </div>
  );
}

export function AdminPanelPage() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState<{
    stats: {
      totalUsers: number;
      activeUsers: number;
      suspendedUsers: number;
      totalDevices: number;
      connectedDevices: number;
      totalInterventions: number;
      uptimeSec: number;
      nodeVersion: string;
    };
    users: Array<{
      id: string;
      email: string;
      role: string;
      status: string;
      profile?: { displayName: string } | null;
      _count: { devices: number; tasks: number; activityLogs: number };
    }>;
    auditLogs: Array<{
      id: string;
      action: string;
      detailsJson: string;
      createdAt: string;
      admin: { email: string };
      target?: { email: string } | null;
    }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAdmin = async () => {
    setError(null);
    try {
      const res = await apiRequest<NonNullable<typeof data>>(
        `/api/admin/overview?q=${encodeURIComponent(search)}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin access denied');
    }
  };

  useEffect(() => {
    loadAdmin();
  }, [search]);

  const updateUser = async (id: string, patch: { role?: string; status?: string }) => {
    await apiRequest(`/api/admin/users/${id}`, { method: 'PATCH', body: patch });
    await loadAdmin();
  };

  if (error) {
    return (
      <Panel title="Administrator Access Required" subtitle="Backend RBAC enforcement">
        <p className="text-sm text-[#F59E0B]">{error}</p>
      </Panel>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Total Registered Users</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {data.stats.totalUsers}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Active Users</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
            {data.stats.activeUsers}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Registered Devices</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#3B82F6] tabular-nums">
            {data.stats.totalDevices} ({data.stats.connectedDevices} online)
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">System Health</div>
          <div className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
            {data.stats.nodeVersion} · up {data.stats.uptimeSec}s
          </div>
        </div>
      </div>

      <Panel
        title="User Account Management"
        subtitle="Server-verified RBAC administration"
        action={
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search email or name..."
            aria-label="Search users"
            className="rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 text-xs text-white"
          />
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
              <tr>
                <th className="py-2 pr-4 font-medium">User</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 font-medium text-right">Devices / Tasks</th>
                <th className="py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4">
                    <div className="font-medium text-white">{u.profile?.displayName || u.email}</div>
                    <div className="font-mono text-xs text-[#9CA3AF]">{u.email}</div>
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-xs text-[#D1D5DB]">{u.role}</td>
                  <td className="py-2.5 pr-4 font-mono text-xs">
                    <span className={u.status === 'ACTIVE' ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                      {u.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-xs text-[#9CA3AF] tabular-nums">
                    {u._count.devices} dev · {u._count.tasks} tasks
                  </td>
                  <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        updateUser(u.id, { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' })
                      }
                      className="text-xs text-[#F59E0B] hover:underline"
                    >
                      {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateUser(u.id, { role: u.role === 'ADMIN' ? 'USER' : 'ADMIN' })
                      }
                      className="text-xs text-[#3B82F6] hover:underline"
                    >
                      Toggle Role
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Admin Audit Logs" subtitle="Immutable log of administrative role & status actions">
        {data.auditLogs.length === 0 ? (
          <p className="text-xs text-[#9CA3AF]">No administrative actions recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-800/80 text-xs">
            {data.auditLogs.map((log) => (
              <li key={log.id} className="flex items-center justify-between py-2 text-[#D1D5DB]">
                <span>
                  <span className="font-mono text-[#3B82F6]">{log.action}</span> · {log.admin.email} →{' '}
                  {log.target?.email || 'system'} ({log.detailsJson})
                </span>
                <span className="font-mono text-[#6B7280]">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
