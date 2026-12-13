import { prisma } from '../db';
import type { TimeframeCategory } from '../../src/utils/calculations';

export interface QuoteSelectionContext {
  userId: string;
  timeframe: TimeframeCategory;
  taskCategory?: string;
  taskPriority?: string;
  deadlineUrgent?: boolean;
  appName?: string;
  strictnessLevel?: number;
  language?: string;
}

function mapTaskCategoryToQuoteCategory(taskCategory?: string): string[] {
  switch ((taskCategory || '').toLowerCase()) {
    case 'programming':
      return ['programming_tech', 'career_development'];
    case 'assignment':
    case 'study':
      return ['academic_success', 'time_management'];
    case 'work':
      return ['career_development', 'time_management'];
    default:
      return ['overcoming_distractions', 'time_management', 'long_term_goals'];
  }
}

export async function selectContextualQuote(ctx: QuoteSelectionContext) {
  const recentHistory = await prisma.quoteDisplayHistory.findMany({
    where: { userId: ctx.userId },
    orderBy: { displayedAt: 'desc' },
    take: 25,
    select: { quoteId: true },
  });
  const recentIds = recentHistory.map((h) => h.quoteId);
  const lastId = recentIds[0] ?? null;

  const allShownRows = await prisma.quoteDisplayHistory.findMany({
    where: { userId: ctx.userId },
    select: { quoteId: true },
    distinct: ['quoteId'],
  });
  const shownSet = new Set(allShownRows.map((r) => r.quoteId));

  const preferredCategories = new Set<string>(mapTaskCategoryToQuoteCategory(ctx.taskCategory));
  if (ctx.timeframe === 'morning') preferredCategories.add('morning_discipline');
  if (ctx.timeframe === 'evening' || ctx.timeframe === 'night' || ctx.timeframe === 'late_night') {
    preferredCategories.add('evening_discipline');
  }
  if (ctx.deadlineUrgent) {
    preferredCategories.add('time_management');
    preferredCategories.add('academic_success');
  }
  if (ctx.appName) {
    preferredCategories.add('overcoming_distractions');
  }

  const allActive = await prisma.motivationalQuote.findMany({
    where: { isActive: true },
    include: { category: true },
  });

  if (allActive.length === 0) {
    return null;
  }

  // Deterministic tiered filtering:
  // 1. Exclude immediate last shown quote (never repeat consecutively!)
  const nonConsecutive = allActive.filter((q) => q.id !== lastId);
  const poolBase = nonConsecutive.length > 0 ? nonConsecutive : allActive;

  // 2. Prefer unused quotes before repeating previously displayed ones
  const unused = poolBase.filter((q) => !shownSet.has(q.id));
  const poolAfterUsage = unused.length > 0 ? unused : poolBase.filter((q) => !recentIds.slice(0, 8).includes(q.id));
  const candidatePool = poolAfterUsage.length > 0 ? poolAfterUsage : poolBase;

  // 3. Score candidates by contextual match (timeframe, category, task type, intensity)
  const scored = candidatePool.map((q) => {
    let score = 0;
    if (q.timeframe === ctx.timeframe) score += 40;
    else if (
      (ctx.timeframe === 'night' && q.timeframe === 'evening') ||
      (ctx.timeframe === 'evening' && q.timeframe === 'night')
    ) {
      score += 18;
    }

    // Late-night protection: strongly prefer late_night quotes so user isn't pushed into sleep deprivation
    if (ctx.timeframe === 'late_night' && q.timeframe === 'late_night') {
      score += 50;
    }

    if (preferredCategories.has(q.categorySlug)) score += 30;
    if (ctx.taskCategory && q.relatedTaskType === ctx.taskCategory.toLowerCase()) score += 20;
    if (ctx.strictnessLevel && Math.abs(q.intensity - ctx.strictnessLevel) <= 1) score += 10;

    return { quote: q, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const topScore = scored[0].score;
  const topBucket = scored.filter((s) => s.score >= topScore - 15).slice(0, 8);

  // Controlled random selection from top contextual bucket
  const picked = topBucket[Math.floor(Math.random() * topBucket.length)].quote;

  await prisma.quoteDisplayHistory.create({
    data: {
      userId: ctx.userId,
      quoteId: picked.id,
      appName: ctx.appName || 'FocusTrace',
      timeframe: ctx.timeframe,
      language: ctx.language || 'en',
    },
  });

  const lang = ctx.language === 'bn' ? 'bn' : 'en';
  return {
    id: picked.id,
    code: picked.code,
    text: lang === 'bn' ? picked.textBn : picked.textEn,
    textEn: picked.textEn,
    textBn: picked.textBn,
    category: picked.category.name,
    categorySlug: picked.categorySlug,
    timeframe: picked.timeframe,
    intensity: picked.intensity,
    language: lang,
  };
}
