import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { EmptyState, Panel } from '../components/common/States';
import type { ApplicationItem, DailyRoutineItem } from '../types/focustrace';
import { formatMinutesHuman } from '../utils/calculations';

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
  onTriggerAttempt,
}: {
  websites: Array<{ domain: string; categorySlug: string; totalSec: number; visits: number; isDistracting: boolean }>;
  onTriggerAttempt: (appName: string) => Promise<void>;
}) {
  return (
    <div className="space-y-6">
      <Panel
        title="Website Usage & Browser Extension Telemetry"
        subtitle="Browser-wide website inspection requires the FocusTrace Chromium Extension (included under clients/browser_extension)"
      >
        {websites.length === 0 ? (
          <EmptyState
            title="No website visits recorded yet"
            description="Install the Chromium Manifest V3 extension or log a website visit from Activity Monitoring."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#9CA3AF]">
                <tr>
                  <th className="py-2 pr-4 font-medium">Domain</th>
                  <th className="py-2 pr-4 font-medium">Category</th>
                  <th className="py-2 pr-4 font-medium text-right">Duration</th>
                  <th className="py-2 pr-4 font-medium text-right">Visits</th>
                  <th className="py-2 font-medium text-right">Intervention Test</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {websites.map((site) => (
                  <tr key={site.domain}>
                    <td className="py-2.5 pr-4 font-mono text-sm text-[#F9FAFB]">{site.domain}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#9CA3AF]">{site.categorySlug}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#D1D5DB]">
                      {Math.round(site.totalSec / 60)}m
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[#9CA3AF]">
                      {site.visits}
                    </td>
                    <td className="py-2.5 text-right">
                      {site.isDistracting ? (
                        <button
                          type="button"
                          onClick={() => onTriggerAttempt(site.domain)}
                          className="text-xs text-[#3B82F6] hover:underline whitespace-nowrap"
                        >
                          Simulate Open
                        </button>
                      ) : (
                        <span className="text-xs text-[#6B7280]">Productive</span>
                      )}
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
