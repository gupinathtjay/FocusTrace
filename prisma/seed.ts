import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { MOTIVATIONAL_QUOTES_SEED, QUOTE_CATEGORIES } from './quotes_bank';

export async function ensureReferenceSeedData(prisma: PrismaClient) {
  // 1. Seed ApplicationCategory and WebsiteCategory
  const baseAppCategories = [
    { slug: 'productive', name: 'Productive', description: 'Development, writing, research, and core work tools' },
    { slug: 'entertainment', name: 'Entertainment', description: 'Social feeds, streaming video, and leisure apps' },
    { slug: 'communication', name: 'Communication', description: 'Messaging, email, and team collaboration apps' },
    { slug: 'utility', name: 'Utility', description: 'System utilities, file managers, and settings' }
  ];

  for (const cat of baseAppCategories) {
    await prisma.applicationCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, description: cat.description },
      create: cat
    });
  }

  const baseWebsiteCategories = [
    { slug: 'productive', name: 'Productive', description: 'Documentation, coding, courses, and research platforms' },
    { slug: 'social_media', name: 'Social Media', description: 'Social networks and short-form feed sites' },
    { slug: 'entertainment', name: 'Entertainment', description: 'Video streaming, gaming, and media sites' },
    { slug: 'productivity', name: 'Productivity', description: 'Notes, docs, calendars, design, and planning tools' },
    { slug: 'other', name: 'Other', description: 'General browsing and uncategorized domains' },
    { slug: 'communication', name: 'Communication', description: 'Legacy web communication category' },
    { slug: 'utility', name: 'Utility', description: 'Legacy web utility category' }
  ];

  for (const wcat of baseWebsiteCategories) {
    await prisma.websiteCategory.upsert({
      where: { slug: wcat.slug },
      update: { name: wcat.name, description: wcat.description },
      create: wcat
    });
  }

  // 2. Seed QuoteCategory
  const catMap = new Map<string, string>();
  for (const qcat of QUOTE_CATEGORIES) {
    const saved = await prisma.quoteCategory.upsert({
      where: { slug: qcat.slug },
      update: { code: qcat.code, name: qcat.name, description: qcat.description },
      create: {
        code: qcat.code,
        slug: qcat.slug,
        name: qcat.name,
        description: qcat.description
      }
    });
    catMap.set(qcat.slug, saved.id);
  }

  // 3. Seed 250 MotivationalQuotes if missing
  const existingQuoteCount = await prisma.motivationalQuote.count({ where: { isCustom: false } });
  if (existingQuoteCount < MOTIVATIONAL_QUOTES_SEED.length) {
    for (const q of MOTIVATIONAL_QUOTES_SEED) {
      const categoryId = catMap.get(q.categorySlug)!;
      await prisma.motivationalQuote.upsert({
        where: { code: q.code },
        update: {
          textEn: q.textEn,
          textBn: q.textBn,
          categoryId,
          categorySlug: q.categorySlug,
          timeframe: q.timeframe,
          careerRelevance: q.careerRelevance,
          relatedTaskType: q.relatedTaskType,
          intensity: q.intensity
        },
        create: {
          code: q.code,
          textEn: q.textEn,
          textBn: q.textBn,
          categoryId,
          categorySlug: q.categorySlug,
          timeframe: q.timeframe,
          careerRelevance: q.careerRelevance,
          relatedTaskType: q.relatedTaskType,
          intensity: q.intensity,
          isActive: true,
          isCustom: false
        }
      });
    }
  }

  // 4. Seed ProductivityStrategy (A-J actions) & InterventionStrategy
  const strategies = [
    { code: 'A', name: 'Display Motivational Quotation', description: 'Show contextual career-focused quotation', nodeType: 'LEAF', baseCost: 1.0, benefit: 4.5 },
    { code: 'B', name: 'Display Pending Task Count', description: 'Show live count and duration of pending mandatory tasks', nodeType: 'LEAF', baseCost: 0.8, benefit: 4.0 },
    { code: 'C', name: 'Recommend Highest-Priority Task', description: 'Surface A* recommended next priority task', nodeType: 'LEAF', baseCost: 1.2, benefit: 6.5 },
    { code: 'D', name: 'Offer Focused Study Session', description: 'Offer one-click configurable focus timer session', nodeType: 'LEAF', baseCost: 2.0, benefit: 8.5 },
    { code: 'E', name: 'Temporary Application Blocking', description: 'Temporarily block distracting app or site', nodeType: 'LEAF', baseCost: 4.0, benefit: 10.0 },
    { code: 'F', name: 'Set Configurable Reminder', description: 'Schedule follow-up reminder interval', nodeType: 'LEAF', baseCost: 1.5, benefit: 4.8 },
    { code: 'G', name: 'Suggest Revised A* Schedule', description: 'Present feasible alternative daily schedule', nodeType: 'LEAF', baseCost: 2.2, benefit: 7.5 },
    { code: 'H', name: 'Display Deadline Warning', description: 'Highlight imminent or overdue task deadline', nodeType: 'LEAF', baseCost: 1.4, benefit: 7.0 },
    { code: 'I', name: 'Offer Restorative Break', description: 'Recommend healthy rest when late night or fatigued', nodeType: 'LEAF', baseCost: 1.1, benefit: 5.5 },
    { code: 'J', name: 'Postpone Optional Tasks', description: 'Defer non-mandatory tasks to preserve focus on critical work', nodeType: 'LEAF', baseCost: 1.6, benefit: 6.0 }
  ];

  for (const s of strategies) {
    await prisma.productivityStrategy.upsert({
      where: { code: s.code },
      update: s,
      create: s
    });
  }

  const interventionPresets = [
    { code: 'LEVEL_1_GENTLE', name: 'Gentle Awareness', actionsJson: JSON.stringify(['A', 'B', 'F']), strictness: 1, description: 'Motivational quotation, pending task count, optional reminder' },
    { code: 'LEVEL_2_MODERATE', name: 'Moderate Focus Nudge', actionsJson: JSON.stringify(['A', 'B', 'C', 'D']), strictness: 2, description: 'Quotation, pending tasks, A* task recommendation, study session' },
    { code: 'LEVEL_3_STRICT', name: 'Strict Priority Guard', actionsJson: JSON.stringify(['A', 'C', 'H', 'E']), strictness: 3, description: 'Strong motivation, deadline/priority highlight, temporary blocking option' },
    { code: 'LEVEL_4_DEEP_FOCUS', name: 'Deep Focus Enforcement', actionsJson: JSON.stringify(['C', 'D', 'E', 'G']), strictness: 4, description: 'Configured temporary blocking, A* task, AO* bundle with emergency override' }
  ];

  for (const p of interventionPresets) {
    await prisma.interventionStrategy.upsert({
      where: { code: p.code },
      update: p,
      create: p
    });
  }

  // 5. Export structured JSON file if running as seed or missing
  const dataDir = path.resolve(process.cwd(), 'data');
  const jsonPath = path.join(dataDir, 'motivational_quotes.json');
  if (!fs.existsSync(jsonPath)) {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(
      jsonPath,
      JSON.stringify(
        {
          version: '1.0.0',
          totalQuotes: MOTIVATIONAL_QUOTES_SEED.length,
          categories: QUOTE_CATEGORIES,
          quotes: MOTIVATIONAL_QUOTES_SEED
        },
        null,
        2
      ),
      'utf-8'
    );
  }
}

// Allow direct CLI execution: npx tsx prisma/seed.ts
if (import.meta.url === `file://${process.argv[1]}`) {
  const prisma = new PrismaClient();
  ensureReferenceSeedData(prisma)
    .then(async () => {
      const count = await prisma.motivationalQuote.count();
      console.log(`Seeded FocusTrace reference data (${count} motivational quotes).`);
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error(err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
