export type NavSection =
  | 'dashboard'
  | 'activity'
  | 'applications'
  | 'websites'
  | 'routine'
  | 'tasks'
  | 'study'
  | 'astar'
  | 'aostar'
  | 'assistant'
  | 'discipline'
  | 'effectiveness'
  | 'reports'
  | 'notifications'
  | 'devices'
  | 'settings'
  | 'admin';

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  photoUrl: string | null;
  bio: string | null;
  careerGoal: string;
  dailyStudyGoalM: number;
  dailyWorkGoalM: number;
  socialLimitM: number;
  targetSleepH: number;
}

export interface UserSettings {
  id: string;
  userId: string;
  timezone: string;
  language: 'en' | 'bn';
  monitoringPaused: boolean;
  consentGranted: boolean;
  theme: string;
  activeDashboardTab: string;
  selectedTaskId: string | null;
  sleepWindowStart: string;
  wakeWindowTarget: string;
  notifyOnReminder: boolean;
  notifyOnIntervention: boolean;
  observationWindowMin?: number;
  deleteAnalyticsWithActivity?: boolean;
}

export interface UserInterventionSettings {
  id: string;
  userId: string;
  strictnessLevel: 1 | 2 | 3 | 4;
  enabled: boolean;
  interveneOnMandatoryOnly: boolean;
  snoozeDurationMin: number;
  blockDurationMin: number;
  allowEmergencyOverride: boolean;
  debounceWindowSec: number;
  distractingApps: string;
  distractingWebsites: string;
  preferredQuoteLang: 'en' | 'bn';
}

export interface FocusTraceUser {
  id: string;
  email: string;
  role: 'USER' | 'ADMIN';
  status: string;
  isDemoAccount: boolean;
  profile: UserProfile | null;
  settings: UserSettings | null;
  interventionSettings: UserInterventionSettings | null;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  category: 'daily' | 'study' | 'programming' | 'assignment' | 'work';
  taskNature: 'MANDATORY' | 'OPTIONAL' | 'HABIT' | 'CAREER_GOAL';
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  estimatedMinutes: number;
  completedMinutes: number;
  deadline: string | null;
  scheduledDate: string;
  preferredStartTime: string | null;
  preferredEndTime: string | null;
  prerequisiteTaskId: string | null;
  completedAt: string | null;
  sourceDevice: string | null;
  createdAt: string;
}

export interface TaskMetrics {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  mandatoryTotal: number;
  mandatoryPending: number;
  optionalPending: number;
  completionPercentage: number;
  remainingWorkMinutes: number;
  mandatoryRemainingMinutes: number;
  closestDeadlineTask: { id: string; title: string; deadline: string; minutesUntil: number } | null;
  feasibleInRemainingDay: boolean;
}

export interface DisciplineResult {
  dateKey: string;
  disciplineScore: number;
  productivityScore: number;
  distractionControlScore: number;
  sleepConsistencyScore: number;
  wakeupDisciplineScore: number;
  contributions: {
    productivity: number;
    distractionControl: number;
    sleepConsistency: number;
    wakeupDiscipline: number;
  };
  missingDataFlags: string[];
  policyNote: string;
}

export interface DeviceRecord {
  id: string;
  name: string;
  deviceType: 'WEB' | 'WINDOWS' | 'ANDROID' | 'CHROMIUM_EXTENSION';
  os: string;
  browserOrVersion: string | null;
  status: 'CONNECTED' | 'DISCONNECTED';
  monitoringEnabled: boolean;
  permissionsJson: string;
  lastSyncAt: string;
  lastActivityText: string | null;
  registeredAt: string;
  sessions?: Array<{ id: string; active: boolean; startedAt: string }>;
}

export interface ApplicationItem {
  id: string;
  name: string;
  categorySlug: 'productive' | 'entertainment' | 'communication' | 'utility';
  isDistracting: boolean;
  dailyLimitMin: number | null;
  totalMinutes: number;
  launchCount: number;
  lastUsedAt: string | null;
}

export interface DailyRoutineItem {
  id: string;
  dateKey: string;
  scheduledAlarmTime: string | null;
  actualWakeTime: string | null;
  snoozeCount: number;
  firstPhoneUsageDelayMin: number | null;
  sleepDurationMin: number | null;
  dataOrigin: 'MANUAL' | 'AUTO_ANDROID';
  notes: string | null;
}

export interface AStarSlot {
  rank?: number;
  taskId: string;
  title: string;
  category: string;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | string;
  taskNature: string;
  durationMin: number;
  startTime: string;
  endTime: string;
  deadline?: string | null;
  preferredWindow?: string | null;
  stepCost: number;
  schedulingExplanation?: string;
}

export interface AStarResultPayload {
  algorithm: string;
  feasible: boolean;
  outdated?: boolean;
  recommendedTaskId: string | null;
  recommendedTaskTitle: string | null;
  recommendedSequence: AStarSlot[];
  scheduledSlots: AStarSlot[];
  priorityRankings?: AStarSlot[];
  deferredTasks: Array<{
    taskId: string;
    title: string;
    priority: string;
    taskNature: string;
    durationMin: number;
    deadline?: string | null;
    reason: string;
  }>;
  estimatedCompletionMin: number;
  totalWorkloadMin: number;
  availableMinutes: number;
  totalTasksProcessed?: number;
  suggestedSessionMin: number;
  deadlineWarnings: string[];
  conflicts: Array<Record<string, unknown>>;
  alternativeSchedule: { todayBlocks: unknown[]; rescheduledTomorrow: unknown[] } | null;
  gCost: number;
  hCost: number;
  fCost: number;
  nodesExpanded: number;
  executionTimeMs?: number;
  explanation: string;
}

export interface AOStarGraphNode {
  id: string;
  label: string;
  type: 'ROOT' | 'AND' | 'OR' | 'LEAF' | string;
  tier?: number;
  cost: number;
  heuristic?: number;
  benefit?: number;
  selected?: boolean;
  expanded?: boolean;
  solved?: boolean;
  pruned?: boolean;
  pruneReason?: string | null;
  impossible?: boolean;
  parentId?: string | null;
  parentIds?: string[];
  childrenCount?: number;
  selectionStatus?: string;
  explanation?: string;
  actionCode: string | null;
  taskId?: string | null;
  taskMeta?: {
    taskId: string;
    title: string;
    priority: string;
    taskNature: string;
    estimatedMinutes: number;
    completedMinutes: number;
    remainingMinutes: number;
    deadline: string;
    isOverdue: boolean;
    prerequisiteTaskId?: string | null;
  } | null;
  statusNote?: string;
}

export interface AOStarResultPayload {
  algorithm: string;
  outdated?: boolean;
  strictnessLevel?: number;
  strictnessLabel?: string;
  rootNode: string;
  detectedProblems: Array<{
    code: string;
    title: string;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    metricSummary: string;
    impact: string;
  }>;
  problemSeveritySummary: string;
  chosenStrategy: string;
  selectedActions: string[];
  actionDetails: Array<{
    code: string;
    name: string;
    category?: string;
    description?: string;
    baseCost: number;
    baseBenefit: number;
    netGain?: number;
  }>;
  stepByStepActionPlan: Array<{
    step: number;
    title: string;
    category: string;
    trigger: string;
    durationOrRule: string;
    expectedBenefit: string;
  }>;
  timeSavingRecommendations: Array<{
    domainOrSource: string;
    currentMin: number;
    recommendedCapMin: number;
    estimatedSavedMin: number;
    action: string;
  }>;
  strategyBreakdown: Array<{
    code: string;
    strategyName: string;
    category: string;
    cost: number;
    benefit: number;
    risk: number;
    netValue: number;
    selected: boolean;
  }>;
  executionPriorityOrder: Array<{
    rank: number;
    actionCode: string;
    title: string;
    priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    urgencyScore: number;
  }>;
  solutionGraph: {
    nodes: AOStarGraphNode[];
    edges: Array<{
      from: string;
      to: string;
      connector: 'AND' | 'OR' | string;
      arcCost: number;
      selected?: boolean;
      pruned?: boolean;
    }>;
  };
  alternatives: Array<{
    branchId: string;
    strategyName: string;
    targetNode: string;
    totalCost: number;
    netUtility?: number;
    selected: boolean;
    feasible?: boolean;
    reason?: string;
  }>;
  totalCost: number;
  expectedBenefit?: number | null;
  insufficientBenefitData?: boolean;
  netUtility: number;
  nodesEvaluated?: number;
  totalNodes?: number;
  iterations: number;
  executionTimeMs?: number;
  solved: boolean;
  totalLoggedMin?: number;
  totalRemainingMin?: number;
  taskSummary?: {
    pendingCount: number;
    completedCount: number;
    overdueCount: number;
    criticalCount: number;
    cycleCount: number;
  };
  explanation: string;
}

export type WebsiteCategorySlug =
  | 'productive'
  | 'social_media'
  | 'entertainment'
  | 'productivity'
  | 'other';

export interface WebsiteActivitySummaryItem {
  domain: string;
  siteName: string;
  categorySlug: WebsiteCategorySlug;
  totalSec: number;
  visits: number;
  usagePercent: number;
  isDistracting: boolean;
  trackingSource: string;
  confidence: 'MEASURED' | 'ESTIMATED' | string;
  dailyLimitMin: number | null;
  limitStatus: 'WITHIN_LIMIT' | 'NEAR_LIMIT' | 'EXCEEDED' | 'NO_LIMIT';
}

export interface WebsiteLimitItem {
  id: string;
  domain: string;
  dailyLimitMin: number;
  timedAccessMin: number;
  strictBlock: boolean;
  enabled: boolean;
  usedTodayMin?: number;
}

export interface WebsiteDashboardPayload {
  range: 'daily' | 'weekly' | 'monthly' | 'custom';
  startDate: string;
  endDate: string;
  kpis: {
    totalScreenTimeMin: number;
    totalWebsiteTimeMin: number;
    productiveWebsiteTimeMin: number;
    distractingWebsiteTimeMin: number;
    mostVisitedWebsite: { domain: string; minutes: number; visits: number } | null;
    mostTimeConsumingWebsite: { domain: string; minutes: number } | null;
    websiteProductivityRatio: number;
  };
  websites: WebsiteActivitySummaryItem[];
  limits: WebsiteLimitItem[];
  charts: {
    dailyTrend: Array<{ dateKey: string; productiveMin: number; distractingMin: number; otherMin: number }>;
    topWebsites: Array<{ domain: string; minutes: number; categorySlug: WebsiteCategorySlug }>;
    categorySplit: Array<{ category: string; minutes: number }>;
  };
  sourceBreakdown: Array<{ trackingSource: string; confidence: string; totalMin: number; domainsCount: number }>;
}

export interface InterventionPayload {
  intervene: boolean;
  blocked?: boolean;
  blockedUntil?: string | null;
  reason?: string;
  interventionId?: string;
  interventionMode?: 'GENTLE' | 'FOCUS' | 'STRICT' | 'TIMED_ACCESS';
  websiteLimitInfo?: {
    domain: string;
    usedTodayMin: number;
    dailyLimitMin: number;
    timedAccessMin: number;
    strictBlock: boolean;
    exceeded: boolean;
  } | null;
  appName: string;
  sourcePlatform?: string;
  currentTime: string;
  timezone?: string;
  timeframe: string;
  strictnessLevel?: number;
  snoozeDurationMin?: number;
  blockDurationMin?: number;
  allowEmergencyOverride?: boolean;
  metrics?: TaskMetrics;
  recommendedTask?: {
    id: string;
    title: string;
    category: string;
    priority: string;
    taskNature: string;
    estimatedMinutes: number;
    remainingMinutes: number;
    deadline: string | null;
  } | null;
  quote?: {
    id: string;
    code: string;
    text: string;
    textEn: string;
    textBn: string;
    category: string;
    categorySlug: string;
    timeframe: string;
    intensity: number;
    language: string;
  } | null;
  astar?: AStarResultPayload;
  aostar?: AOStarResultPayload;
}

export interface FocusSessionItem {
  id: string;
  taskId: string | null;
  interventionId: string | null;
  title: string;
  plannedDurationMin: number;
  actualDurationSec: number;
  status: 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'ABANDONED';
  startedAt: string;
  endedAt: string | null;
  task?: { id: string; title: string; priority: string } | null;
}

export type ConfidenceLevel = 'INSUFFICIENT' | 'LOW' | 'MODERATE' | 'HIGH';

export interface InterventionAggregateStats {
  totalValidInterventions: number;
  eligibleInterventions: number;
  responseActions: number;
  focusConversions: number;
  taskCompletions: number;
  dismissals: number;
  continuedDistractions: number;
  measuredReturnsCount: number;
  totalReturnToFocusSec: number;
  responseRate: number | null;
  focusConversionRate: number | null;
  taskCompletionRate: number | null;
  dismissalRate: number | null;
  distractionContinueRate: number | null;
  avgReturnToFocusSec: number | null;
  confidence: ConfidenceLevel;
}

export interface InterventionAnalyticsPayload {
  filtersApplied: {
    range: 'today' | '7d' | '30d' | '90d' | 'custom';
    startDate: string | null;
    endDate: string | null;
    appName: string;
    quoteCategory: string;
    strictnessLevel: number | null;
    deviceId: string;
    periodLabel: string;
  };
  filterOptions: {
    apps: string[];
    quoteCategories: string[];
    devices: Array<{ id: string; label: string }>;
    strictnessLevels: number[];
  };
  methodologyNote: string;
  overview: InterventionAggregateStats & {
    totalInterventions: number;
    outcomeDistribution: Array<{ category: string; count: number; percentage: number | null }>;
  };
  trends: {
    daily: Array<InterventionAggregateStats & { dateKey: string; totalInterventions: number }>;
    weekly: Array<
      InterventionAggregateStats & {
        weekKey: string;
        startDate: string;
        endDate: string;
        totalInterventions: number;
      }
    >;
    monthly: Array<InterventionAggregateStats & { monthKey: string; totalInterventions: number }>;
  };
  quotations: {
    quotes: Array<{
      quoteId: string;
      quoteCode: string;
      quoteText: string;
      categorySlug: string;
      timeframe: string;
      displaysCount: number;
      focusStartsCount: number;
      taskCompletionsCount: number;
      returnCount: number;
      dismissalsCount: number;
      continuedDistractionCount: number;
      avgReturnToFocusSec: number | null;
      effectivenessRate: number | null;
      confidenceLevel: ConfidenceLevel;
    }>;
    byCategory: Array<{
      categorySlug: string;
      displaysCount: number;
      focusConversionRate: number | null;
      taskCompletionRate: number | null;
      effectivenessRate: number | null;
      confidence: ConfidenceLevel;
    }>;
    byTimeframe: Array<{
      period: string;
      displaysCount: number;
      focusConversionRate: number | null;
      taskCompletionRate: number | null;
      effectivenessRate: number | null;
      confidence: ConfidenceLevel;
    }>;
    topEffective: InterventionAnalyticsPayload['quotations']['quotes'];
    leastEffective: InterventionAnalyticsPayload['quotations']['quotes'];
    minSampleThreshold: number;
  };
  timeframes: {
    periods: Array<{
      period: string;
      totalInterventions: number;
      focusConversionRate: number | null;
      taskCompletionRate: number | null;
      dismissalRate: number | null;
      successRate: number | null;
      avgReturnToFocusSec: number | null;
      avgTaskInitiationSec: number | null;
      confidence: ConfidenceLevel;
    }>;
    mostSuccessfulPeriod: string | null;
    mostCommonDistractionPeriod: string | null;
    highestDismissalPeriod: string | null;
    highestFocusConversionPeriod: string | null;
    distractionHeatmap: Array<{
      day: string;
      morning: number;
      afternoon: number;
      evening: number;
      night: number;
      late_night: number;
    }>;
  };
  strategies: {
    levels: Array<
      InterventionAggregateStats & {
        strictnessLevel: number;
        label: string;
        interventionsCount: number;
        successRate: number | null;
      }
    >;
    aostarStrategies: Array<
      InterventionAggregateStats & {
        strategyName: string;
        strictnessLevel: number;
        interventionsCount: number;
        successRate: number | null;
      }
    >;
    recommendedLevelSummary: string;
  };
  astarEffectiveness: {
    totalRecommendations: number;
    completedCount: number;
    focusStartedCount: number;
    completionRate: number | null;
    focusStartRate: number | null;
    confidence: ConfidenceLevel;
    taskBreakdown: Array<{ taskId: string; title: string; attempts: number; completed: number }>;
    recentFeedbackRecords: Array<{
      id: string;
      algorithm: string;
      parameterKey: string;
      adjustmentSummary: string;
      evidenceSampleSize: number;
      confidence: ConfidenceLevel;
      recordedAt: string;
    }>;
  };
  insights: Array<{
    insightKey: string;
    category: string;
    message: string;
    sampleSize: number;
    periodLabel: string;
    confidence: ConfidenceLevel;
  }>;
  recentEvents: Array<{
    id: string;
    appName: string;
    deviceLabel: string;
    sourcePlatform: string;
    dateKey: string;
    timeOfDay: string;
    strictnessLevel: number;
    quoteText: string | null;
    quoteCategory: string | null;
    aostarStrategy: string | null;
    recommendedTaskTitle: string | null;
    outcomeCategory: string;
    userResponse: string | null;
    returnToFocusSec: number | null;
    triggeredAt: string;
  }>;
  settings: {
    observationWindowMin: number;
    deleteAnalyticsWithActivity: boolean;
  };
}

