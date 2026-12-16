import { useState } from 'react';
import { Globe, Plus, Shield, ShieldAlert, Trash2 } from 'lucide-react';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { EmptyState, Panel } from '../components/common/States';
import type {
  ApplicationItem,
  DailyRoutineItem,
  WebsiteCategorySlug,
  WebsiteDashboardPayload,
  WebsiteLimitItem,
} from '../types/focustrace';
import { formatMinutesHuman } from '../utils/calculations';
import { WEBSITE_CATEGORY_LABELS, WEBSITE_CATEGORY_SLUGS } from '../utils/websiteCategories';

export function ActivityMonitoringPage({
  logs,
  summary,
  dailySeries,
  monitoringPaused,
  onLogActivity,
  onToggleMonitoring,
  onClearActivity,
  onLoadSampleData,
}: {
  logs: Array<{
    id: string;
    sourceType: string;
    appOrDomain: string;
    categorySlug: string;
    durationSec: number;
    launchCount: number;
    sourceOrigin: string;
    startedAt: string;
    device?: { name: string; deviceType: string } | null;
  }>;
  summary: {
    totalMinutes: number;
    productiveMinutes: number;
    distractionMinutes: number;
    communicationMinutes: number;
    utilityMinutes: number;
    hasDemoRecords: boolean;
  } | null;
  dailySeries: Array<{ dateKey: string; productiveMin: number; distractionMin: number; totalMin: number }>;
  monitoringPaused: boolean;
  onLogActivity: (payload: {
    sourceType: 'APPLICATION' | 'WEBSITE';
    appOrDomain: string;
    categorySlug: 'productive' | 'entertainment' | 'communication' | 'utility';
    durationSec: number;
  }) => Promise<void>;
  onToggleMonitoring: () => Promise<void>;
  onClearActivity: (mode: 'demo' | 'all') => Promise<void>;
  onLoadSampleData: () => Promise<void>;
}) {
  const [sourceType, setSourceType] = useState<'APPLICATION' | 'WEBSITE'>('APPLICATION');
  const [appOrDomain, setAppOrDomain] = useState('');
  const [categorySlug, setCategorySlug] = useState<'productive' | 'entertainment' | 'communication' | 'utility'>('productive');
  const [minutes, setMinutes] = useState(30);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appOrDomain.trim()) return;
    await onLogActivity({
      sourceType,
      appOrDomain: appOrDomain.trim(),
      categorySlug,
      durationSec: Math.max(60, minutes * 60),
    });
    setAppOrDomain('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F9FAFB]">Digital Activity Monitoring</h1>
          <p className="text-xs text-[#9CA3AF]">
            Aggregated telemetry from Windows Agent, Chromium Extension, Android UsageStatsManager, and Web sessions
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleMonitoring}
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap ${
              monitoringPaused
                ? 'border-amber-500/40 text-amber-300'
                : 'border-slate-700 text-[#D1D5DB] hover:text-white'
            }`}
          >
            {monitoringPaused ? 'Resume Monitoring' : 'Pause Monitoring'}
          </button>
          {summary?.hasDemoRecords && (
            <button
              type="button"
              onClick={() => onClearActivity('demo')}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-[#D1D5DB] hover:border-red-500/40 hover:text-red-300 whitespace-nowrap"
            >
              Remove Sample Demo Data
            </button>
          )}
          <button
            type="button"
            onClick={() => onClearActivity('all')}
            className="rounded-lg border border-slate-800 px-3.5 py-2 text-xs text-[#9CA3AF] hover:text-red-300 whitespace-nowrap"
          >
            Delete My Activity Data
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Total Tracked</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
            {formatMinutesHuman(summary?.totalMinutes ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Productive</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#10B981] tabular-nums">
            {formatMinutesHuman(summary?.productiveMinutes ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Entertainment / Distraction</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#F59E0B] tabular-nums">
            {formatMinutesHuman(summary?.distractionMinutes ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="text-xs text-[#9CA3AF]">Communication &amp; Utility</div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#3B82F6] tabular-nums">
            {formatMinutesHuman((summary?.communicationMinutes ?? 0) + (summary?.utilityMinutes ?? 0))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel title="Daily Breakdown Chart" subtitle="Screen time distribution by day">
          <ChartCanvas
            type="bar"
            ariaLabel="Daily screen time chart"
            height={220}
            data={{
              labels: dailySeries.length > 0 ? dailySeries.map((d) => d.dateKey.slice(5)) : ['Today'],
              datasets: [
                {
                  label: 'Productive (m)',
                  data: dailySeries.length > 0 ? dailySeries.map((d) => d.productiveMin) : [0],
                  backgroundColor: '#10B981',
                  borderRadius: 4,
                },
                {
                  label: 'Distraction (m)',
                  data: dailySeries.length > 0 ? dailySeries.map((d) => d.distractionMin) : [0],
                  backgroundColor: '#F59E0B',
                  borderRadius: 4,
                },
              ],
            }}
          />
        </Panel>

        <Panel title="Log Manual Activity Entry" subtitle="Manual fallback when native desktop/Android agent is offline">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="act-type" className="block text-xs text-[#9CA3AF] mb-1">Type</label>
                <select
                  id="act-type"
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as 'APPLICATION' | 'WEBSITE')}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
                >
                  <option value="APPLICATION">Application</option>
                  <option value="WEBSITE">Website</option>
                </select>
              </div>
              <div>
                <label htmlFor="act-cat" className="block text-xs text-[#9CA3AF] mb-1">Category</label>
                <select
                  id="act-cat"
                  value={categorySlug}
                  onChange={(e) =>
                    setCategorySlug(e.target.value as 'productive' | 'entertainment' | 'communication' | 'utility')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
                >
                  <option value="productive">Productive</option>
                  <option value="entertainment">Entertainment</option>
                  <option value="communication">Communication</option>
                  <option value="utility">Utility</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label htmlFor="act-name" className="block text-xs text-[#9CA3AF] mb-1">
                  Application or Domain
                </label>
                <input
                  id="act-name"
                  type="text"
                  required
                  value={appOrDomain}
                  onChange={(e) => setAppOrDomain(e.target.value)}
                  placeholder="e.g., Visual Studio Code or github.com"
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="act-min" className="block text-xs text-[#9CA3AF] mb-1">Minutes</label>
                <input
                  id="act-min"
                  type="number"
                  min={1}
                  max={720}
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value) || 10)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={monitoringPaused}
              className="rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              Record Activity
            </button>
          </form>
        </Panel>
      </div>

      <Panel title="Activity Event Log" subtitle="Recent recorded sessions with device & origin transparency">
        {logs.length === 0 ? (
          <EmptyState
            title="No activity logs yet"
            description="Connect the Windows Agent, Android App, Browser Extension, or log an entry above."
            actionLabel="Load Sample Productivity Data"
            onAction={onLoadSampleData}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-2 pr-4 font-medium">App / Domain</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium">Origin</th>
                  <th className="py-2 pr-4 font-medium text-right">Duration</th>
                  <th className="py-2 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.slice(0, 30).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#F9FAFB]">{log.appOrDomain}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#9CA3AF]">{log.categorySlug}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#9CA3AF]">{log.sourceOrigin}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#D1D5DB]">
                      {Math.round(log.durationSec / 60)}m
                    </td>
                    <td className="py-2.5 text-right font-mono text-xs text-[#9CA3AF]">
                      {new Date(log.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function ApplicationUsagePage({
  applications,
  onAddApp,
  onUpdateApp,
  onDeleteApp,
}: {
  applications: ApplicationItem[];
  onAddApp: (payload: {
    name: string;
    categorySlug: ApplicationItem['categorySlug'];
    isDistracting: boolean;
    dailyLimitMin: number | null;
  }) => Promise<void>;
  onUpdateApp: (id: string, patch: Partial<ApplicationItem>) => Promise<void>;
  onDeleteApp: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [categorySlug, setCategorySlug] = useState<ApplicationItem['categorySlug']>('productive');
  const [isDistracting, setIsDistracting] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAddApp({
      name: name.trim(),
      categorySlug,
      isDistracting,
      dailyLimitMin: isDistracting ? 30 : null,
    });
    setName('');
  };

  return (
    <div className="space-y-6">
      <Panel title="Add or Categorize Application" subtitle="Customize Productive, Entertainment, Communication, and Utility rules">
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label htmlFor="new-app-name" className="block text-xs text-[#9CA3AF] mb-1">
              Application Name
            </label>
            <input
              id="new-app-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Figma, PyCharm, Discord"
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="new-app-cat" className="block text-xs text-[#9CA3AF] mb-1">
              Category
            </label>
            <select
              id="new-app-cat"
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value as ApplicationItem['categorySlug'])}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
            >
              <option value="productive">Productive</option>
              <option value="entertainment">Entertainment</option>
              <option value="communication">Communication</option>
              <option value="utility">Utility</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex items-center gap-2 pb-2">
            <input
              id="new-app-distract"
              type="checkbox"
              checked={isDistracting}
              onChange={(e) => setIsDistracting(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-[#080B12]"
            />
            <label htmlFor="new-app-distract" className="text-xs text-[#D1D5DB]">
              Trigger Guard
            </label>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Save App</span>
            </button>
          </div>
        </form>
      </Panel>

      <Panel title="Tracked Applications" subtitle="Recategorize or toggle distraction intervention triggers">
        {applications.length === 0 ? (
          <EmptyState
            title="No tracked applications"
            description="Add an application above or connect the Windows/Android agent."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Application</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium">Distraction Guard</th>
                  <th className="py-2 pr-4 font-medium text-right">Usage</th>
                  <th className="py-2 pr-4 font-medium text-right">Launches</th>
                  <th className="py-2 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {applications.map((app) => (
                  <tr key={app.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#F9FAFB]">{app.name}</td>
                    <td className="py-2.5 pr-4">
                      <select
                        aria-label={`Category for ${app.name}`}
                        value={app.categorySlug}
                        onChange={(e) =>
                          onUpdateApp(app.id, {
                            categorySlug: e.target.value as ApplicationItem['categorySlug'],
                          })
                        }
                        className="rounded border border-slate-700 bg-[#080B12] px-2 py-1 text-xs text-white"
                      >
                        <option value="productive">Productive</option>
                        <option value="entertainment">Entertainment</option>
                        <option value="communication">Communication</option>
                        <option value="utility">Utility</option>
                      </select>
                    </td>
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() => onUpdateApp(app.id, { isDistracting: !app.isDistracting })}
                        className={`font-mono text-xs ${
                          app.isDistracting ? 'text-[#F59E0B]' : 'text-[#9CA3AF]'
                        }`}
                      >
                        {app.isDistracting ? 'Monitored' : 'Allowed'}
                      </button>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#D1D5DB]">
                      {formatMinutesHuman(app.totalMinutes)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#9CA3AF]">
                      {app.launchCount}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteApp(app.id)}
                        aria-label={`Remove ${app.name}`}
                        className="rounded p-1 text-[#9CA3AF] hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function WebsiteUsagePage({
  websites,
  dashboard,
  range,
  customStart,
  customEnd,
  onChangeRange,
  onChangeCategory,
  onSaveLimit,
  onToggleLimit,
  onDeleteLimit,
  onLogManualVisit,
  onTriggerAttempt,
}: {
  websites: Array<{
    domain: string;
    siteName?: string;
    categorySlug: string;
    totalSec: number;
    visits: number;
    usagePercent?: number;
    isDistracting: boolean;
    trackingSource?: string;
    confidence?: string;
    dailyLimitMin?: number | null;
    limitStatus?: string;
  }>;
  dashboard: WebsiteDashboardPayload | null;
  range: 'daily' | 'weekly' | 'monthly' | 'custom';
  customStart: string;
  customEnd: string;
  onChangeRange: (nextRange: 'daily' | 'weekly' | 'monthly' | 'custom', start?: string, end?: string) => Promise<void>;
  onChangeCategory: (domain: string, categorySlug: WebsiteCategorySlug) => Promise<void>;
  onSaveLimit: (payload: {
    domain: string;
    dailyLimitMin: number;
    timedAccessMin: number;
    strictBlock: boolean;
  }) => Promise<void>;
  onToggleLimit: (limit: WebsiteLimitItem, patch: { enabled?: boolean; strictBlock?: boolean }) => Promise<void>;
  onDeleteLimit: (id: string) => Promise<void>;
  onLogManualVisit: (domain: string, minutes: number) => Promise<void>;
  onTriggerAttempt: (appName: string) => Promise<void>;
}) {
  const [limitDomain, setLimitDomain] = useState('youtube.com');
  const [dailyLimitMin, setDailyLimitMin] = useState(45);
  const [timedAccessMin, setTimedAccessMin] = useState(10);
  const [strictBlock, setStrictBlock] = useState(false);

  const [manualDomain, setManualDomain] = useState('');
  const [manualMinutes, setManualMinutes] = useState(20);
  const [startInput, setStartInput] = useState(customStart);
  const [endInput, setEndInput] = useState(customEnd);
  const [saving, setSaving] = useState(false);

  const kpis = dashboard?.kpis;
  const rows = dashboard?.websites ?? websites;
  const limits = dashboard?.limits ?? [];
  const dailyTrend = dashboard?.charts.dailyTrend ?? [];
  const topWebsites = dashboard?.charts.topWebsites ?? [];
  const categorySplit = dashboard?.charts.categorySplit ?? [];
  const sourceBreakdown = dashboard?.sourceBreakdown ?? [];

  const handleSaveLimitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!limitDomain.trim() || saving) return;
    setSaving(true);
    try {
      await onSaveLimit({
        domain: limitDomain.trim(),
        dailyLimitMin: Math.max(1, Math.min(720, Number(dailyLimitMin) || 30)),
        timedAccessMin: Math.max(1, Math.min(120, Number(timedAccessMin) || 10)),
        strictBlock,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleManualLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualDomain.trim() || saving) return;
    setSaving(true);
    try {
      await onLogManualVisit(manualDomain.trim(), Math.max(1, Math.min(480, Number(manualMinutes) || 15)));
      setManualDomain('');
    } finally {
      setSaving(false);
    }
  };

  const categoryColor = (cat: string) => {
    if (cat === 'productive') return '#10B981';
    if (cat === 'productivity') return '#3B82F6';
    if (cat === 'social_media') return '#F59E0B';
    if (cat === 'entertainment') return '#EF4444';
    return '#6B7280';
  };

  return (
    <div className="space-y-6">
      {/* Header & Timeframe Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#F9FAFB]">Website Activity Tracker &amp; Usage Limits</h1>
          <p className="text-xs text-[#9CA3AF]">
            Domain-level analytics from Chromium Extension, Android Focus Browser, Accessibility Detector, and Web Logs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['daily', 'weekly', 'monthly', 'custom'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeRange(r, startInput, endInput)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                range === r
                  ? 'bg-[#3B82F6] text-white'
                  : 'border border-slate-700 text-[#9CA3AF] hover:text-white'
              }`}
            >
              {r === 'custom' ? 'Custom Range' : r}
            </button>
          ))}
        </div>
      </div>

      {range === 'custom' && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div>
            <label htmlFor="web-range-start" className="block text-xs text-[#9CA3AF] mb-1">
              Start Date
            </label>
            <input
              id="web-range-start"
              type="date"
              value={startInput}
              onChange={(e) => setStartInput(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 font-mono text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="web-range-end" className="block text-xs text-[#9CA3AF] mb-1">
              End Date
            </label>
            <input
              id="web-range-end"
              type="date"
              value={endInput}
              onChange={(e) => setEndInput(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 font-mono text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => onChangeRange('custom', startInput, endInput)}
            className="rounded-lg bg-[#3B82F6] px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            Apply Dates
          </button>
          {dashboard && (
            <span className="font-mono text-xs text-[#9CA3AF]">
              Showing {dashboard.startDate} to {dashboard.endDate}
            </span>
          )}
        </div>
      )}

      {/* 7 KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Total Screen Time</div>
          <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
            {formatMinutesHuman(kpis?.totalScreenTimeMin ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Website Time</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#3B82F6] tabular-nums">
            {formatMinutesHuman(kpis?.totalWebsiteTimeMin ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Productive Time</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#10B981] tabular-nums">
            {formatMinutesHuman(kpis?.productiveWebsiteTimeMin ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Distracting Time</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#F59E0B] tabular-nums">
            {formatMinutesHuman(kpis?.distractingWebsiteTimeMin ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Most Visited Site</div>
          <div className="mt-1 font-mono text-sm font-semibold text-white truncate">
            {kpis?.mostVisitedWebsite ? kpis.mostVisitedWebsite.domain : '—'}
          </div>
          <div className="text-[11px] font-mono text-[#9CA3AF]">
            {kpis?.mostVisitedWebsite ? `${kpis.mostVisitedWebsite.visits} visits` : 'No data'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Top Time Consumer</div>
          <div className="mt-1 font-mono text-sm font-semibold text-white truncate">
            {kpis?.mostTimeConsumingWebsite ? kpis.mostTimeConsumingWebsite.domain : '—'}
          </div>
          <div className="text-[11px] font-mono text-[#9CA3AF]">
            {kpis?.mostTimeConsumingWebsite ? `${kpis.mostTimeConsumingWebsite.minutes}m` : 'No data'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-3.5">
          <div className="text-[11px] text-[#9CA3AF]">Productivity Ratio</div>
          <div className="mt-1 font-mono text-lg font-bold text-[#10B981] tabular-nums">
            {kpis?.websiteProductivityRatio ?? 0}%
          </div>
        </div>
      </div>

      {/* 3 Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Panel title="Website Trend" subtitle="Productive vs distracting minutes over range">
          <ChartCanvas
            type="bar"
            ariaLabel="Website daily trend chart"
            height={220}
            data={{
              labels: dailyTrend.length > 0 ? dailyTrend.map((d) => d.dateKey.slice(5)) : ['Today'],
              datasets: [
                {
                  label: 'Productive (m)',
                  data: dailyTrend.length > 0 ? dailyTrend.map((d) => d.productiveMin) : [0],
                  backgroundColor: '#10B981',
                  borderRadius: 4,
                },
                {
                  label: 'Distracting (m)',
                  data: dailyTrend.length > 0 ? dailyTrend.map((d) => d.distractingMin) : [0],
                  backgroundColor: '#F59E0B',
                  borderRadius: 4,
                },
              ],
            }}
          />
        </Panel>

        <Panel title="Top 10 Websites" subtitle="Minutes spent on highest-usage domains">
          <ChartCanvas
            type="bar"
            ariaLabel="Top 10 websites chart"
            height={220}
            data={{
              labels: topWebsites.length > 0 ? topWebsites.map((w) => w.domain) : ['No websites'],
              datasets: [
                {
                  label: 'Minutes',
                  data: topWebsites.length > 0 ? topWebsites.map((w) => w.minutes) : [0],
                  backgroundColor: topWebsites.length > 0 ? topWebsites.map((w) => categoryColor(w.categorySlug)) : ['#374151'],
                  borderRadius: 4,
                },
              ],
            }}
          />
        </Panel>

        <Panel title="Category Split" subtitle="Time across 5 website classifications">
          <ChartCanvas
            type="doughnut"
            ariaLabel="Website category split chart"
            height={220}
            data={{
              labels:
                categorySplit.length > 0
                  ? categorySplit.map((c) => WEBSITE_CATEGORY_LABELS[c.category as WebsiteCategorySlug] || c.category)
                  : ['No data'],
              datasets: [
                {
                  label: 'Minutes',
                  data: categorySplit.length > 0 ? categorySplit.map((c) => Math.max(1, c.minutes)) : [1],
                  backgroundColor:
                    categorySplit.length > 0 ? categorySplit.map((c) => categoryColor(c.category)) : ['#1F2937'],
                },
              ],
            }}
          />
        </Panel>
      </div>

      {/* Domain Activity Table with Inline Category Override */}
      <Panel
        title="Tracked Websites &amp; Domain Categorization"
        subtitle="Override domain categories inline — changes propagate immediately to analytics, limits, and AO* planning"
      >
        {rows.length === 0 ? (
          <EmptyState
            title="No website visits recorded in this date range"
            description="Install the Chromium Extension (clients/browser_extension), use the Android Focus Browser, or log a manual domain below."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Website</th>
                  <th className="py-2 pr-4 font-medium">Category Override</th>
                  <th className="py-2 pr-4 font-medium text-right">Duration</th>
                  <th className="py-2 pr-4 font-medium text-right">Share</th>
                  <th className="py-2 pr-4 font-medium text-right">Visits</th>
                  <th className="py-2 pr-4 font-medium">Limit Status</th>
                  <th className="py-2 pr-4 font-medium">Source &amp; Confidence</th>
                  <th className="py-2 font-medium text-right">Guard Test</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {rows.map((site) => (
                  <tr key={site.domain}>
                    <td className="py-2.5 pr-4">
                      <div className="font-mono text-sm font-medium text-[#F9FAFB]">{site.domain}</div>
                      {site.siteName && <div className="text-[11px] text-[#9CA3AF]">{site.siteName}</div>}
                    </td>
                    <td className="py-2.5 pr-4">
                      <select
                        aria-label={`Category for ${site.domain}`}
                        value={site.categorySlug}
                        onChange={(e) => onChangeCategory(site.domain, e.target.value as WebsiteCategorySlug)}
                        className="rounded border border-slate-700 bg-[#080B12] px-2 py-1 text-xs text-white"
                      >
                        {WEBSITE_CATEGORY_SLUGS.map((slug) => (
                          <option key={slug} value={slug}>
                            {WEBSITE_CATEGORY_LABELS[slug]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#D1D5DB]">
                      {Math.round(site.totalSec / 60)}m
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#9CA3AF]">
                      {site.usagePercent ?? 0}%
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#9CA3AF]">
                      {site.visits}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-mono text-[11px] ${
                          site.limitStatus === 'EXCEEDED'
                            ? 'bg-red-500/15 text-red-300'
                            : site.limitStatus === 'NEAR_LIMIT'
                            ? 'bg-amber-500/15 text-amber-300'
                            : site.limitStatus === 'WITHIN_LIMIT'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-[#9CA3AF]'
                        }`}
                      >
                        {site.limitStatus === 'NO_LIMIT'
                          ? 'No Limit'
                          : `${site.limitStatus?.replace('_', ' ')} (${site.dailyLimitMin}m)`}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">
                      <div className="font-mono text-[11px] text-[#D1D5DB]">
                        {site.trackingSource || 'CHROME_EXTENSION'}
                      </div>
                      <div className="font-mono text-[10px] text-[#9CA3AF]">
                        {site.confidence || 'MEASURED'}
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      {site.isDistracting || site.limitStatus === 'EXCEEDED' ? (
                        <button
                          type="button"
                          onClick={() => onTriggerAttempt(site.domain)}
                          className="text-xs text-[#3B82F6] hover:underline whitespace-nowrap"
                        >
                          Simulate Open
                        </button>
                      ) : (
                        <span className="text-xs text-[#6B7280]">Focused</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Website Usage Limits & Intervention Modes + Source Accuracy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <Panel
            title="Website Usage Limits &amp; Intervention Modes"
            subtitle="Configure per-domain daily caps, Timed Access windows, or Strict Blocking"
          >
            <form onSubmit={handleSaveLimitSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end mb-4">
              <div className="sm:col-span-5">
                <label htmlFor="limit-domain" className="block text-xs text-[#9CA3AF] mb-1">
                  Website Domain
                </label>
                <input
                  id="limit-domain"
                  type="text"
                  required
                  value={limitDomain}
                  onChange={(e) => setLimitDomain(e.target.value)}
                  placeholder="e.g., youtube.com"
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="limit-daily-min" className="block text-xs text-[#9CA3AF] mb-1">
                  Daily Cap (m)
                </label>
                <input
                  id="limit-daily-min"
                  type="number"
                  min={1}
                  max={720}
                  value={dailyLimitMin}
                  onChange={(e) => setDailyLimitMin(Number(e.target.value) || 30)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 font-mono text-sm text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="limit-timed-min" className="block text-xs text-[#9CA3AF] mb-1">
                  Timed (m)
                </label>
                <input
                  id="limit-timed-min"
                  type="number"
                  min={1}
                  max={120}
                  value={timedAccessMin}
                  onChange={(e) => setTimedAccessMin(Number(e.target.value) || 10)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 font-mono text-sm text-white"
                />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-[#D1D5DB]">
                  <input
                    type="checkbox"
                    checked={strictBlock}
                    onChange={(e) => setStrictBlock(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-700 bg-[#080B12]"
                  />
                  <span>Strict Block</span>
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Save Limit</span>
                </button>
              </div>
            </form>

            <div className="flex flex-wrap gap-2 mb-4">
              {[
                { domain: 'youtube.com', cap: 45 },
                { domain: 'facebook.com', cap: 20 },
                { domain: 'instagram.com', cap: 15 },
                { domain: 'reddit.com', cap: 20 },
              ].map((preset) => (
                <button
                  key={preset.domain}
                  type="button"
                  onClick={() => {
                    setLimitDomain(preset.domain);
                    setDailyLimitMin(preset.cap);
                  }}
                  className="rounded border border-slate-700 px-2.5 py-1 font-mono text-[11px] text-[#9CA3AF] hover:text-white"
                >
                  {preset.domain} ({preset.cap}m)
                </button>
              ))}
            </div>

            {limits.length === 0 ? (
              <p className="text-xs text-[#9CA3AF]">No domain usage limits set yet.</p>
            ) : (
              <div className="space-y-2">
                {limits.map((lim) => {
                  const used = lim.usedTodayMin ?? 0;
                  const exceeded = lim.enabled && used >= lim.dailyLimitMin;
                  return (
                    <div
                      key={lim.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#080B12] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          {lim.strictBlock ? (
                            <ShieldAlert className="h-4 w-4 text-red-400" />
                          ) : (
                            <Shield className="h-4 w-4 text-[#3B82F6]" />
                          )}
                          <span className="font-mono text-sm font-medium text-white">{lim.domain}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                              exceeded
                                ? 'bg-red-500/20 text-red-300'
                                : 'bg-slate-800 text-[#9CA3AF]'
                            }`}
                          >
                            {used}m / {lim.dailyLimitMin}m today
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#9CA3AF]">
                          Mode: {lim.strictBlock ? 'Strict Blocking' : `Timed Access (${lim.timedAccessMin}m)`}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleLimit(lim, { strictBlock: !lim.strictBlock })}
                          className="rounded border border-slate-700 px-2 py-1 text-[11px] text-[#D1D5DB] hover:text-white"
                        >
                          {lim.strictBlock ? 'Switch to Timed' : 'Make Strict'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLimit(lim, { enabled: !lim.enabled })}
                          className={`rounded border px-2 py-1 text-[11px] ${
                            lim.enabled
                              ? 'border-emerald-500/40 text-emerald-300'
                              : 'border-slate-700 text-[#9CA3AF]'
                          }`}
                        >
                          {lim.enabled ? 'Enabled' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLimit(lim.id)}
                          aria-label={`Delete limit for ${lim.domain}`}
                          className="rounded p-1 text-[#9CA3AF] hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <Panel
            title="Log Website Session &amp; Sync Check"
            subtitle="Record domain activity from web console or test Chromium/Android sync ingestion"
          >
            <form onSubmit={handleManualLogSubmit} className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label htmlFor="manual-web-dom" className="block text-xs text-[#9CA3AF] mb-1">
                    Domain
                  </label>
                  <input
                    id="manual-web-dom"
                    type="text"
                    required
                    value={manualDomain}
                    onChange={(e) => setManualDomain(e.target.value)}
                    placeholder="e.g., github.com or youtube.com"
                    className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="manual-web-min" className="block text-xs text-[#9CA3AF] mb-1">
                    Minutes
                  </label>
                  <input
                    id="manual-web-min"
                    type="number"
                    min={1}
                    max={480}
                    value={manualMinutes}
                    onChange={(e) => setManualMinutes(Number(e.target.value) || 15)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-2.5 py-2 font-mono text-sm text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Log &amp; Auto-Categorize Domain</span>
              </button>
            </form>
          </Panel>

          <Panel
            title="Capture Sources &amp; Accuracy Transparency"
            subtitle="Measured telemetry vs estimated browser accessibility detection"
          >
            <div className="space-y-2 text-xs">
              {sourceBreakdown.length === 0 ? (
                <p className="text-[#9CA3AF]">No source breakdown available in current range.</p>
              ) : (
                sourceBreakdown.map((src) => (
                  <div
                    key={`${src.trackingSource}-${src.confidence}`}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#080B12] px-3 py-2"
                  >
                    <div>
                      <div className="font-mono text-white">{src.trackingSource}</div>
                      <div className="text-[11px] text-[#9CA3AF]">
                        {src.domainsCount} domains · Confidence: {src.confidence}
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-[#3B82F6]">{src.totalMin}m</div>
                  </div>
                ))
              )}
              <p className="pt-2 text-[11px] leading-relaxed text-[#9CA3AF]">
                Chromium Extension (desktop) and Android Focus Browser record exact domain foreground seconds (MEASURED). Android UsageStatsManager measures total Chrome app foreground time; per-domain inspection in mobile Chrome requires optional user-enabled AccessibilityService URL bar reading (ESTIMATED).
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

export function DailyRoutinePage({
  routines,
  onSaveRoutine,
}: {
  routines: DailyRoutineItem[];
  onSaveRoutine: (payload: {
    scheduledAlarmTime: string;
    actualWakeTime: string;
    snoozeCount: number;
    firstPhoneUsageDelayMin: number;
    sleepDurationMin: number;
    notes?: string;
  }) => Promise<void>;
}) {
  const latest = routines[0];
  const [alarm, setAlarm] = useState(latest?.scheduledAlarmTime || '07:00');
  const [wake, setWake] = useState(latest?.actualWakeTime || '07:05');
  const [snoozes, setSnoozes] = useState(latest?.snoozeCount ?? 0);
  const [phoneDelay, setPhoneDelay] = useState(latest?.firstPhoneUsageDelayMin ?? 20);
  const [sleepHours, setSleepHours] = useState(
    latest?.sleepDurationMin ? Number((latest.sleepDurationMin / 60).toFixed(1)) : 7.5
  );
  const [notes, setNotes] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveRoutine({
      scheduledAlarmTime: alarm,
      actualWakeTime: wake,
      snoozeCount: snoozes,
      firstPhoneUsageDelayMin: phoneDelay,
      sleepDurationMin: Math.round(sleepHours * 60),
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel
          title="Log Daily Morning & Sleep Routine"
          subtitle="Manual entry fallback when Android UsageStatsManager / Alarm sync is not active"
        >
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="r-alarm" className="block text-xs text-[#9CA3AF] mb-1">Scheduled Alarm</label>
              <input
                id="r-alarm"
                type="time"
                value={alarm}
                onChange={(e) => setAlarm(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="r-wake" className="block text-xs text-[#9CA3AF] mb-1">Actual Wake Time</label>
              <input
                id="r-wake"
                type="time"
                value={wake}
                onChange={(e) => setWake(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="r-snooze" className="block text-xs text-[#9CA3AF] mb-1">Snooze Count</label>
              <input
                id="r-snooze"
                type="number"
                min={0}
                max={20}
                value={snoozes}
                onChange={(e) => setSnoozes(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="r-sleep" className="block text-xs text-[#9CA3AF] mb-1">Sleep Duration (hours)</label>
              <input
                id="r-sleep"
                type="number"
                step="0.5"
                min={2}
                max={14}
                value={sleepHours}
                onChange={(e) => setSleepHours(Number(e.target.value) || 7.5)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="r-phone" className="block text-xs text-[#9CA3AF] mb-1">
                First Phone Delay (min)
              </label>
              <input
                id="r-phone"
                type="number"
                min={0}
                max={480}
                value={phoneDelay}
                onChange={(e) => setPhoneDelay(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 font-mono text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="r-notes" className="block text-xs text-[#9CA3AF] mb-1">Notes</label>
              <input
                id="r-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Rested / early study..."
                className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="col-span-2">
              <button
                type="submit"
                className="rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
              >
                Save Routine &amp; Update Discipline Score
              </button>
            </div>
          </form>
        </Panel>

        <Panel title="Sleep Consistency Trend" subtitle="Hours slept across recorded dates">
          <ChartCanvas
            type="line"
            ariaLabel="Sleep duration consistency chart"
            height={220}
            data={{
              labels: routines.length > 0 ? [...routines].reverse().map((r) => r.dateKey.slice(5)) : ['Today'],
              datasets: [
                {
                  label: 'Sleep (hours)',
                  data:
                    routines.length > 0
                      ? [...routines].reverse().map((r) =>
                          r.sleepDurationMin ? Number((r.sleepDurationMin / 60).toFixed(1)) : 0
                        )
                      : [0],
                  borderColor: '#8B5CF6',
                  backgroundColor: 'rgba(139, 92, 246, 0.14)',
                  fill: true,
                  tension: 0.25,
                },
              ],
            }}
          />
        </Panel>
      </div>

      <Panel title="Routine History" subtitle="Explicitly distinguishes MANUAL vs AUTO_ANDROID captured records">
        {routines.length === 0 ? (
          <EmptyState title="No routine records yet" description="Save today's sleep and alarm record above." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Alarm</th>
                  <th className="py-2 pr-4 font-medium">Wake</th>
                  <th className="py-2 pr-4 font-medium text-right">Snoozes</th>
                  <th className="py-2 pr-4 font-medium text-right">Sleep</th>
                  <th className="py-2 font-medium text-right">Origin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {routines.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 font-mono text-white">{r.dateKey}</td>
                    <td className="py-2.5 pr-4 font-mono text-[#9CA3AF]">{r.scheduledAlarmTime || '—'}</td>
                    <td className="py-2.5 pr-4 font-mono text-[#D1D5DB]">{r.actualWakeTime || '—'}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{r.snoozeCount}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                      {r.sleepDurationMin ? formatMinutesHuman(r.sleepDurationMin) : '—'}
                    </td>
                    <td className="py-2.5 text-right font-mono text-xs text-[#9CA3AF]">{r.dataOrigin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
