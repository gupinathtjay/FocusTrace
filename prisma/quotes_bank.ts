export interface SeedQuoteItem {
  code: string;
  textEn: string;
  textBn: string;
  categoryCode: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
  categorySlug:
    | 'career_development'
    | 'time_management'
    | 'programming_tech'
    | 'academic_success'
    | 'long_term_goals'
    | 'overcoming_distractions'
    | 'morning_discipline'
    | 'evening_discipline';
  timeframe: 'morning' | 'afternoon' | 'evening' | 'night' | 'late_night';
  careerRelevance: string;
  relatedTaskType: 'daily' | 'study' | 'programming' | 'assignment' | 'work' | 'general';
  intensity: 1 | 2 | 3 | 4;
}

export const QUOTE_CATEGORIES = [
  {
    code: 'A',
    slug: 'career_development',
    name: 'Career Development',
    description: 'Building a lasting career, technical mastery, and consistent professional growth.'
  },
  {
    code: 'B',
    slug: 'time_management',
    name: 'Time Management',
    description: 'Protecting non-renewable hours, honoring deadlines, and investing daily effort.'
  },
  {
    code: 'C',
    slug: 'programming_tech',
    name: 'Programming & Technical Learning',
    description: 'Deep problem-solving, algorithm practice, shipping software, and engineering craft.'
  },
  {
    code: 'D',
    slug: 'academic_success',
    name: 'Academic Success',
    description: 'Completing assignments, exam mastery, research rigor, and structured study habits.'
  },
  {
    code: 'E',
    slug: 'long_term_goals',
    name: 'Long-Term Goals',
    description: 'Patient compounding, professional reputation, and building meaningful work.'
  },
  {
    code: 'F',
    slug: 'overcoming_distractions',
    name: 'Overcoming Distractions',
    description: 'Resisting infinite scroll, conquering procrastination, and choosing purpose over impulse.'
  },
  {
    code: 'G',
    slug: 'morning_discipline',
    name: 'Morning Discipline',
    description: 'Winning the first hours of the day with calm intention and high-value study.'
  },
  {
    code: 'H',
    slug: 'evening_discipline',
    name: 'Evening Discipline',
    description: 'Closing open loops, reviewing progress, protecting sleep, and preparing tomorrow.'
  }
] as const;

type RawTuple = [
  string, // textEn
  string, // textBn
  SeedQuoteItem['timeframe'],
  SeedQuoteItem['relatedTaskType'],
  1 | 2 | 3 | 4,
  string // careerRelevance
];

const CAT_A: RawTuple[] = [
  ["Careers are forged in the quiet hours when nobody is watching your screen.", "ক্যারিয়ার গড়ে ওঠে সেই নীরব সময়ে, যখন কেউ আপনার স্ক্রিনের দিকে তাকিয়ে থাকে না।", "morning", "work", 2, "professional_discipline"],
  ["Every completed project is a permanent brick in your professional reputation.", "প্রতিটি সম্পন্ন প্রজেক্ট আপনার পেশাগত সুনামের একটি স্থায়ী ভিত্তি।", "afternoon", "work", 2, "reputation"],
  ["Skill mastery compounds faster when you guard your daily learning block.", "প্রতিদিনের শেখার সময়টুকু রক্ষা করলে দক্ষতা দ্রুত বহুগুণ বৃদ্ধি পায়।", "morning", "study", 2, "skill_growth"],
  ["Do not trade long-term career leverage for short-term digital noise.", "স্বল্পমেয়াদি ডিজিটাল কোলাহলের বিনিময়ে দীর্ঘমেয়াদি ক্যারিয়ার সম্ভাবনা হারাবেন না।", "afternoon", "work", 3, "career_focus"],
  ["Employers and clients notice the consistency you practice before opportunities arrive.", "সুযোগ আসার আগেই আপনি যে ধারাবাহিকতা অনুশীলন করেন, সেটিই আপনার পরিচয় গড়ে দেয়।", "morning", "work", 2, "consistency"],
  ["Ten focused hours this week will outlast ten thousand scrolled posts.", "এই সপ্তাহের দশ ঘণ্টা মনোযোগী কাজ দশ হাজার স্ক্রল করা পোস্টের চেয়ে বেশি মূল্যবান।", "evening", "work", 3, "output_over_consumption"],
  ["Your future title depends on the hard problems you finish today.", "আপনার ভবিষ্যতের অবস্থান নির্ভর করে আজ আপনি কোন কঠিন কাজটি শেষ করছেন তার ওপর।", "afternoon", "programming", 3, "advancement"],
  ["Excellence is rarely dramatic; it is the habit of finishing what you scheduled.", "শ্রেষ্ঠত্ব কোনো নাটকীয় বিষয় নয়; এটি নির্ধারিত কাজ শেষ করার একটি অভ্যাস।", "evening", "daily", 2, "reliability"],
  ["Treat your study desk like your first engineering office.", "আপনার পড়ার টেবিলকে আপনার প্রথম পেশাদার কর্মক্ষেত্র হিসেবে সম্মান দিন।", "morning", "study", 1, "professionalism"],
  ["Depth of expertise separates builders from spectators in every industry.", "গভীর দক্ষতাই প্রতিটি ক্ষেত্রে নির্মাতাদের দর্শকদের থেকে আলাদা করে।", "afternoon", "programming", 2, "expertise"],
  ["One uninterrupted work sprint builds more confidence than a week of wishful planning.", "এক সপ্তাহের কল্পিত পরিকল্পনার চেয়ে একটি নিরবচ্ছিন্ন কাজের সেশন বেশি আত্মবিশ্বাস দেয়।", "afternoon", "work", 2, "execution"],
  ["Build a portfolio of finished milestones, not half-started intentions.", "অসমাপ্ত ইচ্ছার তালিকা নয়, সম্পন্ন মাইলফলকের একটি পোর্টফোলিও তৈরি করুন।", "evening", "programming", 3, "portfolio"],
  ["Professional freedom is earned through deliberate daily self-management.", "পেশাগত স্বাধীনতা অর্জিত হয় প্রতিদিনের সচেতন আত্ম-নিয়ন্ত্রণের মাধ্যমে।", "morning", "daily", 2, "autonomy"],
  ["Your calendar reflects what your career will look like five years from now.", "আপনার প্রতিদিনের সময়সূচি বলে দেয় পাঁচ বছর পর আপনার ক্যারিয়ার কোথায় দাঁড়াবে।", "morning", "work", 2, "trajectory"],
  ["Small daily competence gains create unstoppable career momentum.", "প্রতিদিনের ছোট ছোট দক্ষতা অর্জন এক অপ্রতিরোধ্য ক্যারিয়ার গতি তৈরি করে।", "afternoon", "study", 1, "momentum"],
  ["The market rewards reliability under deadline more than occasional brilliance.", "মাঝেমধ্যের প্রতিভার চেয়ে সময়মতো কাজ শেষ করার নির্ভরযোগ্যতা বেশি মূল্য পায়।", "evening", "work", 3, "dependability"],
  ["Invest today's energy in skills that still pay dividends a decade ahead.", "আজকের শক্তি এমন দক্ষতায় বিনিয়োগ করুন যা দশ বছর পরও আপনাকে ফল দেবে।", "morning", "programming", 2, "durability"],
  ["Finish the demanding task first; your confidence will carry the rest of the day.", "কঠিন কাজটি আগে শেষ করুন; সেই আত্মবিশ্বাস দিনের বাকি সময় আপনাকে এগিয়ে নেবে।", "morning", "work", 2, "initiative"],
  ["Every hour of deliberate practice moves you ahead of passive competition.", "সচেতন অনুশীলনের প্রতিটি ঘণ্টা আপনাকে নিষ্ক্রিয় প্রতিযোগীদের চেয়ে এগিয়ে রাখে।", "afternoon", "study", 2, "competitive_edge"],
  ["Respected specialists are simply learners who refused to drift.", "সম্মানিত বিশেষজ্ঞরা হলেন সেই শিক্ষার্থী, যাঁরা মনোযোগ হারাতে অস্বীকার করেছিলেন।", "evening", "study", 2, "specialization"],
  ["Protect your reputation with yourself by completing today's priority list.", "আজকের অগ্রাধিকার তালিকা শেষ করে নিজের কাছে নিজের বিশ্বাসযোগ্যতা রক্ষা করুন।", "night", "daily", 3, "self_trust"],
  ["Career breakthroughs look sudden only to those who missed the daily preparation.", "ক্যারিয়ারের সাফল্য কেবল তাদের কাছেই আকস্মিক মনে হয়, যারা প্রতিদিনের প্রস্তুতি দেখেনি।", "afternoon", "work", 2, "preparation"],
  ["Show up for your craft with the same focus you expect from a senior mentor.", "একজন অভিজ্ঞ পরামর্শদাতার কাছ থেকে আপনি যেমন মনোযোগ আশা করেন, নিজের কাজেও তেমন মনোযোগ দিন।", "morning", "programming", 2, "craftsmanship"],
  ["Real progress is measurable output delivered before the day closes.", "দিন শেষ হওয়ার আগে পরিমাপযোগ্য কাজ সম্পন্ন করাই প্রকৃত অগ্রগতি।", "evening", "work", 2, "delivery"],
  ["Every distraction you decline is a quiet investment in your next promotion or role.", "আপনি যে প্রতিটি বিভ্রান্তি এড়িয়ে চলেন, তা আপনার পরবর্তী সুযোগের নীরব বিনিয়োগ।", "afternoon", "work", 2, "opportunity"],
  ["Stop waiting for motivation to work; let completed work create your motivation.", "কাজের জন্য অনুপ্রেরণার অপেক্ষা বন্ধ করুন; সম্পন্ন কাজই আপনার অনুপ্রেরণা তৈরি করবে।", "morning", "daily", 3, "action_first"],
  ["Great careers are built in blocks of 45 focused minutes, repeated daily.", "উন্নত ক্যারিয়ার গড়ে ওঠে প্রতিদিন পুনরাবৃত্ত ৪৫ মিনিটের মনোযোগী কাজের সমন্বয়ে।", "afternoon", "study", 1, "focused_blocks"],
  ["Keep promises to your future self by finishing what you started this morning.", "সকালে শুরু করা কাজ শেষ করে আপনার ভবিষ্যৎ নিজের প্রতি দেওয়া প্রতিশ্রুতি রক্ষা করুন।", "night", "work", 2, "integrity"],
  ["When you rest tonight, let it follow honest effort rather than regret.", "রাতে যখন বিশ্রাম নেবেন, তখন তা যেন অনুশোচনার নয়, সৎ প্রচেষ্টার পর আসে।", "late_night", "daily", 1, "sustainable_pace"],
  ["Sustainable career growth respects both deep work and restorative sleep.", "টেকসই ক্যারিয়ার উন্নতি গভীর মনোযোগের কাজ এবং পর্যাপ্ত ঘুম—উভয়কেই সম্মান করে।", "late_night", "daily", 1, "sustainability"],
  ["Write down tomorrow's primary career task and close your eyes with clarity.", "আগামীকালের প্রধান ক্যারিয়ার কাজটি লিখে রাখুন এবং স্পষ্ট মন নিয়ে বিশ্রাম নিন।", "late_night", "work", 1, "clarity"],
  ["Your trajectory changes the moment you treat preparation as non-negotiable.", "যে মুহূর্তে আপনি প্রস্তুতিকে অপরিহার্য মনে করবেন, আপনার পথচলা বদলে যাবে।", "morning", "study", 2, "commitment"]
];

const CAT_B: RawTuple[] = [
  ["Time spent scrolling cannot be refunded when your deadline arrives.", "ডেডলাইন চলে এলে স্ক্রলিংয়ে নষ্ট করা সময় আর ফেরত পাওয়া যায় না।", "afternoon", "assignment", 3, "deadline_awareness"],
  ["An hour protected now saves three hours of panic tonight.", "এখন একটি ঘণ্টা রক্ষা করলে রাতে তিন ঘণ্টার আতঙ্ক থেকে বাঁচা যায়।", "morning", "assignment", 3, "proactive_time"],
  ["Minutes leak silently through unplanned tabs; close them before they cost your day.", "অপরিকল্পিত ট্যাবের ভেতর দিয়ে সময় নীরবে ঝরে যায়; দিন নষ্ট হওয়ার আগেই সেগুলো বন্ধ করুন।", "afternoon", "daily", 3, "time_leakage"],
  ["Start the clock on one concrete task instead of negotiating with delay.", "বিলম্বের সাথে আপস না করে একটি নির্দিষ্ট কাজের জন্য সময় গণনা শুরু করুন।", "morning", "daily", 2, "starting_now"],
  ["Deadlines reward early traction, not last-minute adrenaline.", "ডেডলাইন শেষ মুহূর্তের তাড়াহুড়োকে নয়, শুরুর দিকের অগ্রগতিকে পুরস্কৃত করে।", "afternoon", "assignment", 2, "early_traction"],
  ["Guard your peak energy hours for tasks that actually move your goals.", "আপনার দিনের সবচেয়ে কর্মক্ষম ঘণ্টাগুলো কেবল গুরুত্বপূর্ণ কাজের জন্য সংরক্ষণ করুন।", "morning", "work", 2, "energy_allocation"],
  ["You do not need more hours in the day; you need fewer interruptions per hour.", "আপনার দিনে আরও বেশি ঘণ্টার প্রয়োজন নেই; প্রতিটি ঘণ্টায় কম বাধা প্রয়োজন।", "afternoon", "daily", 2, "uninterrupted_time"],
  ["Every five-minute check fragments twenty minutes of deep concentration.", "প্রতি পাঁচ মিনিটের অপ্রয়োজনীয় খোঁজ বিশ মিনিটের গভীর মনোযোগ ভেঙে দেয়।", "afternoon", "programming", 3, "attention_residue"],
  ["Schedule your rest deliberately so distraction stops masquerading as recovery.", "সচেতনভাবে বিশ্রামের সময় ঠিক করুন, যাতে বিভ্রান্তি বিশ্রামের ছদ্মবেশ নিতে না পারে।", "evening", "daily", 2, "intentional_rest"],
  ["What feels urgent on a feed is rarely important for your life.", "নিউজফিডে যা জরুরি মনে হয়, আপনার জীবনের জন্য তা কদাচিৎই গুরুত্বপূর্ণ।", "evening", "daily", 3, "prioritization"],
  ["Convert vague intentions into a timed 25-minute block right now.", "অস্পষ্ট ইচ্ছাকে এখনই ২৫ মিনিটের একটি নির্দিষ্ট কাজের ব্লকে রূপান্তর করুন।", "morning", "study", 2, "timeboxing"],
  ["Respecting your schedule is the clearest form of self-respect.", "নিজের সময়সূচিকে সম্মান করাই আত্মসম্মানের সবচেয়ে স্পষ্ট রূপ।", "morning", "daily", 1, "self_respect"],
  ["Finish one pending item before opening any entertainment stream.", "বিনোদনের কোনো মাধ্যম খোলার আগে অন্তত একটি বাকি থাকা কাজ শেষ করুন।", "afternoon", "daily", 3, "earn_leisure"],
  ["Time consciousness turns ordinary talent into extraordinary output.", "সময়ের সচেতনতা সাধারণ মেধাকে অসাধারণ ফলাফলে পরিণত করে।", "morning", "work", 2, "time_consciousness"],
  ["Delay makes easy tasks heavy and hard tasks intimidating.", "বিলম্ব সহজ কাজকে ভারী এবং কঠিন কাজকে ভীতিকর করে তোলে।", "evening", "assignment", 3, "anti_procrastination"],
  ["Measure your day by completed priorities, not hours spent near a screen.", "স্ক্রিনের সামনে কাটানো ঘণ্টা নয়, সম্পন্ন করা অগ্রাধিকার দিয়ে দিনটিকে মাপুন।", "night", "daily", 2, "outcome_metrics"],
  ["The clock is moving whether you build or browse; choose building.", "আপনি কাজ করুন বা ব্রাউজ করুন, সময় থেমে থাকবে না; কাজ করাকেই বেছে নিন।", "afternoon", "programming", 3, "intentional_choice"],
  ["A realistic schedule followed calmly beats an impossible plan abandoned by noon.", "দুপুরেই পরিত্যক্ত অবাস্তব পরিকল্পনার চেয়ে শান্তভাবে অনুসৃত বাস্তবসম্মত রুটিন অনেক ভালো।", "morning", "daily", 1, "realism"],
  ["Close pending commitments while the evening is still yours.", "সন্ধ্যা এখনো আপনার হাতে থাকতেই বাকি থাকা কাজগুলো গুটিয়ে ফেলুন।", "evening", "assignment", 2, "evening_closure"],
  ["Treat 30 focused minutes as a real unit of progress, never too small to start.", "৩০ মিনিটের মনোযোগী সময়কে প্রকৃত অগ্রগতির একক মনে করুন; শুরু করার জন্য এটি কখনোই কম নয়।", "afternoon", "study", 1, "micro_sprints"],
  ["Late-night exhaustion cannot repair daytime distraction; protect tomorrow by sleeping.", "দিনের বেলার বিভ্রান্তির ক্ষতি গভীর রাতের ক্লান্তিতে পূরণ হয় না; ঘুমিয়ে আগামীকালকে রক্ষা করুন।", "late_night", "daily", 1, "sleep_protection"],
  ["When it is past midnight, rescheduling calmly is smarter than forcing tired errors.", "মধ্যরাত পেরিয়ে গেলে ক্লান্ত অবস্থায় ভুল করার চেয়ে শান্তভাবে আগামীকালের জন্য সময় পুনর্নির্ধারণ করা বুদ্ধিমানের কাজ।", "late_night", "study", 1, "smart_rescheduling"],
  ["Your highest leverage habit is starting your top task within ten minutes of sitting down.", "বসার দশ মিনিটের মধ্যে প্রধান কাজটি শুরু করাই আপনার সবচেয়ে কার্যকর অভ্যাস।", "morning", "work", 2, "activation_energy"],
  ["Do not let an untracked afternoon quietly erase a strong morning.", "একটি অনিয়ন্ত্রিত বিকেলকে আপনার সকালের সুন্দর অর্জন মুছে ফেলতে দেবেন না।", "afternoon", "daily", 2, "afternoon_recovery"],
  ["Every deadline is easier forty-eight hours early than two hours late.", "দুই ঘণ্টা দেরি করার চেয়ে আটচল্লিশ ঘণ্টা আগে প্রতিটি ডেডলাইন অনেক সহজ।", "evening", "assignment", 3, "buffer_time"],
  ["Attention is your scarcest career currency; budget it before spending it.", "মনোযোগ আপনার সবচেয়ে মূল্যবান সম্পদ; ব্যয় করার আগে এর হিসাব করুন।", "morning", "work", 2, "attention_budget"],
  ["If a task takes under 45 minutes, finishing it now eliminates hours of mental clutter.", "কোনো কাজে ৪৫ মিনিটের কম সময় লাগলে এখনই তা শেষ করা ঘণ্টার পর ঘণ্টা মানসিক চাপ দূর করে।", "afternoon", "daily", 2, "mental_clarity"],
  ["End your workday cleanly instead of dragging unfinished stress into midnight.", "অসমাপ্ত কাজের চাপ মধ্যরাত পর্যন্ত টেনে না নিয়ে কাজটি পরিচ্ছন্নভাবে শেষ করুন।", "night", "work", 2, "clean_shutdown"],
  ["Consistency in small daily blocks beats heroic all-nighters every single semester.", "সারা রাত জেগে পড়ার চেয়ে প্রতিদিন নিয়মিত অল্প সময় পড়া প্রতিবারই ভালো ফল দেয়।", "night", "study", 2, "steady_effort"],
  ["Rest on schedule tonight so tomorrow's deep work starts sharp.", "আজ রাতে সময়মতো বিশ্রাম নিন, যাতে আগামীকালের কঠিন কাজ সতেজ মনে শুরু করতে পারেন।", "late_night", "daily", 1, "recovery"],
  ["Track where your hours go and your priorities will quickly align.", "আপনার ঘণ্টাগুলো কোথায় যাচ্ছে তা লক্ষ্য করলেই অগ্রাধিকারগুলো দ্রুত ঠিক হয়ে যাবে।", "evening", "daily", 1, "time_auditing"],
  ["Five focused starts each week transform an overwhelming backlog into steady progress.", "সপ্তাহে পাঁচটি মনোযোগী শুরু একটি বিশাল অসমাপ্ত কাজের স্তূপকেও স্থির অগ্রগতিতে বদলে দেয়।", "morning", "work", 2, "backlog_clearing"]
];

const CAT_C: RawTuple[] = [
  ["One solved algorithm today sharpens your engineering intuition for years.", "আজ সমাধান করা একটি অ্যালগরিদম আপনার প্রকৌশল দক্ষতাকে বহু বছর ধরে শানিত রাখবে।", "morning", "programming", 2, "algorithms"],
  ["Clean code is written by minds that stayed focused long enough to understand the problem.", "পরিচ্ছন্ন কোড কেবল সেই মন থেকেই আসে, যে সমস্যাটি বোঝার মতো দীর্ঘ সময় মনোযোগ ধরে রেখেছে।", "afternoon", "programming", 2, "code_quality"],
  ["Debug your distractions with the same rigor you apply to failing tests.", "ফেইল করা টেস্ট যেভাবে ডিবাগ করেন, ঠিক সেই নিষ্ঠার সাথে আপনার বিভ্রান্তিগুলোও দূর করুন।", "afternoon", "programming", 3, "engineering_rigor"],
  ["Shipping one working module beats reading ten tutorials without typing.", "হাতে-কলমে কোড না লিখে দশটি টিউটোরিয়াল দেখার চেয়ে একটি কার্যকর মডিউল তৈরি করা শ্রেয়।", "morning", "programming", 2, "building"],
  ["Technical fluency grows only when you stay through the uncomfortable debugging phase.", "অস্বস্তিকর ডিবাগিং পর্যায়ে ধৈর্য ধরে থাকলে তবেই প্রযুক্তিগত দক্ষতা গড়ে ওঠে।", "afternoon", "programming", 2, "persistence"],
  ["Commit your daily engineering progress before opening social feeds.", "সামাজিক মাধ্যম খোলার আগে আজকের প্রোগ্রামিং অগ্রগতি কমিট করুন।", "evening", "programming", 3, "daily_commits"],
  ["Strong systems engineers are built one data structure and one architecture note at a time.", "দক্ষ সিস্টেম ইঞ্জিনিয়ার তৈরি হয় একটি একটি ডেটা স্ট্রাকচার ও আর্কিটেকচার অনুশীলনের মাধ্যমে।", "morning", "programming", 2, "systems_thinking"],
  ["Context switching kills flow state in software engineering; protect a 60-minute build block.", "বারবার কাজ বদলানো প্রোগ্রামিংয়ের প্রবাহ নষ্ট করে; ৬০ মিনিটের নিরবচ্ছিন্ন সময় রক্ষা করুন।", "afternoon", "programming", 3, "flow_state"],
  ["Every bug you trace patiently trains your architectural judgment.", "ধৈর্য ধরে খুঁজে বের করা প্রতিটি বাগ আপনার কারিগরি বিচারবুদ্ধিকে শক্তিশালী করে।", "afternoon", "programming", 1, "debugging"],
  ["Write tests, verify edge cases, and finish the feature cleanly before calling it done.", "টেস্ট লিখুন, প্রান্তিক শর্ত যাচাই করুন এবং কাজটিকে পরিচ্ছন্নভাবে শেষ করুন।", "evening", "programming", 2, "software_craft"],
  ["Your GitHub history is an honest mirror of your daily technical discipline.", "আপনার গিটহাব ইতিহাস আপনার প্রতিদিনের কারিগরি শৃঙ্খলার সৎ প্রতিফলন।", "morning", "programming", 2, "consistency"],
  ["Read documentation deeply instead of skimming clips; real understanding saves weeks.", "ছোট ক্লিপের পেছনে না ছুটে গভীরভাবে ডকুমেন্টেশন পড়ুন; প্রকৃত জ্ঞান সপ্তাহের সময় বাঁচায়।", "afternoon", "programming", 2, "deep_learning"],
  ["Hard technical concepts yield quickly to 45 minutes of distraction-free practice.", "বিভ্রান্তিহীন ৪৫ মিনিটের অনুশীলনের কাছে কঠিন কারিগরি ধারণাও দ্রুত সহজ হয়ে যায়।", "morning", "programming", 2, "deliberate_practice"],
  ["Refactor your habits the way you refactor tangled legacy code.", "জটিল লিগ্যাসি কোড যেভাবে পরিষ্কার করেন, নিজের অভ্যাসগুলোও সেভাবে গুছিয়ে নিন।", "evening", "programming", 2, "self_improvement"],
  ["Great software is never built in scattered three-minute bursts between notifications.", "নোটিফিকেশনের ফাঁকে ফাঁকে তিন মিনিটের খণ্ডিত সময়ে কখনো ভালো সফটওয়্যার তৈরি হয় না।", "afternoon", "programming", 3, "deep_work"],
  ["Solve one problem without hints before checking the solution tab.", "সমাধান দেখার আগে কোনো সাহায্য ছাড়াই অন্তত একটি সমস্যা নিজে সমাধানের চেষ্টা করুন।", "morning", "programming", 2, "problem_solving"],
  ["Technical confidence comes from building real systems that run end-to-end.", "শুরু থেকে শেষ পর্যন্ত বাস্তবসম্মত সিস্টেম তৈরি করলেই কারিগরি আত্মবিশ্বাস আসে।", "afternoon", "programming", 2, "full_stack"],
  ["Keep your terminal open and your social tabs closed until the build passes.", "বিল্ড সফল না হওয়া পর্যন্ত আপনার টার্মিনাল খোলা রাখুন এবং অপ্রয়োজনীয় ট্যাব বন্ধ রাখুন।", "evening", "programming", 3, "build_discipline"],
  ["Automate repetition, document decisions, and respect complexity budgets.", "পুনরাবৃত্তি স্বয়ংক্রিয় করুন, সিদ্ধান্ত নথিভুক্ত করুন এবং পরিচ্ছন্ন নকশা বজায় রাখুন।", "afternoon", "programming", 1, "architecture"],
  ["A tired mind introduces twice as many bugs; stop coding at a sensible hour.", "ক্লান্ত মন দ্বিগুণ বাগ তৈরি করে; যুক্তিসঙ্গত সময়ে কোডিং শেষ করে বিশ্রাম নিন।", "late_night", "programming", 1, "rested_mind"],
  ["Close the IDE cleanly after committing today's fix, and let sleep consolidate your learning.", "আজকের সমাধান কমিট করে আইডিই বন্ধ করুন এবং ঘুমের মাধ্যমে শেখা বিষয়টি দৃঢ় হতে দিন।", "late_night", "programming", 1, "memory_consolidation"],
  ["Master fundamentals—algorithms, OS, databases, networks—and frameworks become effortless.", "মূল ভিত্তি—অ্যালগরিদম, ওএস, ডেটাবেস, নেটওয়ার্ক—আয়ত্ত করলে যেকোনো ফ্রেমওয়ার্ক সহজ হয়ে যায়।", "morning", "programming", 2, "fundamentals"],
  ["Every line of deliberate code you write today reduces interview anxiety tomorrow.", "আজ আপনি যত্ন নিয়ে যে প্রতিটি লাইন কোড লিখছেন, তা আগামীকালের ভয় দূর করবে।", "afternoon", "programming", 2, "readiness"],
  ["Finish your core technical task now; tutorials and tech feeds will still exist later.", "এখন আপনার মূল কারিগরি কাজটি শেষ করুন; টিউটোরিয়াল ও টেক ফিড পরেও পাওয়া যাবে।", "evening", "programming", 2, "execution_over_consumption"],
  ["Think on paper first, then implement cleanly in code.", "প্রথমে কাগজে চিন্তা গুছিয়ে নিন, তারপর পরিচ্ছন্ন কোডে রূপ দিন।", "morning", "programming", 1, "design_first"],
  ["Steady daily problem solving builds engineering judgment no shortcut can imitate.", "নিয়মিত প্রতিদিনের সমস্যা সমাধান এমন প্রকৌশল দক্ষতা গড়ে তোলে যার কোনো বিকল্প নেই।", "afternoon", "programming", 2, "judgment"],
  ["One finished prototype teaches more than a month of passive reading.", "এক মাসের নিষ্ক্রিয় পাঠের চেয়ে একটি সম্পন্ন প্রোটোটাইপ অনেক বেশি শেখায়।", "evening", "programming", 2, "prototyping"],
  ["Guard your evening coding session from endless video rabbit holes.", "অন্তহীন ভিডিও দেখার ফাঁদ থেকে আপনার সন্ধ্যার কোডিং সেশনকে রক্ষা করুন।", "night", "programming", 3, "evening_focus"],
  ["Leave a clear TODO note for morning instead of debugging past 1 AM.", "রাত ১টার পর ডিবাগিং না করে সকালের জন্য একটি পরিষ্কার নোট লিখে বিশ্রাম নিন।", "late_night", "programming", 1, "healthy_limits"],
  ["Strong engineers know when to push through and when to rest and return sharp.", "দক্ষ প্রকৌশলীরা জানেন কখন চালিয়ে যেতে হবে আর কখন বিশ্রাম নিয়ে সতেজ হয়ে ফিরতে হবে।", "night", "programming", 1, "pacing"],
  ["Build with patience; reliable software is always the result of calm focus.", "ধৈর্যের সাথে নির্মাণ করুন; নির্ভরযোগ্য সফটওয়্যার সর্বদা শান্ত মনোযোগেরই ফল।", "morning", "programming", 1, "calm_execution"]
];

const CAT_D: RawTuple[] = [
  ["Complete the assignment section before midnight panic turns study into guesswork.", "মধ্যরাতের আতঙ্ক পড়াশোনাকে অনুমানে পরিণত করার আগেই অ্যাসাইনমেন্টের অংশটুকু শেষ করুন।", "evening", "assignment", 3, "assignment_completion"],
  ["Exams reward months of quiet revision, not one frantic night of cramming.", "পরীক্ষা এক রাতের তাড়াহুড়ো নয়, মাসের পর মাসের নীরব অনুশীলনকে পুরস্কৃত করে।", "afternoon", "study", 2, "exam_prep"],
  ["Active recall for thirty minutes outperforms three hours of distracted rereading.", "বিভ্রান্ত হয়ে তিন ঘণ্টা পড়ার চেয়ে ত্রিশ মিনিট সক্রিয় অনুশীলন অনেক বেশি কার্যকর।", "morning", "study", 2, "study_technique"],
  ["Finish today's lecture notes while the concepts are still fresh in memory.", "ধারণাগুলো মনে সতেজ থাকতেই আজকের লেকচার নোটগুলো গুছিয়ে ফেলুন।", "afternoon", "study", 2, "retention"],
  ["Academic freedom comes from staying ahead of submissions rather than chasing extensions.", "সময় বাড়ানোর পেছনে না ছুটে নির্ধারিত সময়ের আগেই কাজ জমা দেওয়া শিক্ষাজীবনে স্বস্তি আনে।", "morning", "assignment", 2, "submission_discipline"],
  ["One solved problem set today removes weight from every subject on your schedule.", "আজ সমাধান করা একটি প্রবলেম সেট আপনার পুরো রুটিনের চাপ কমিয়ে দেয়।", "afternoon", "assignment", 2, "workload_balance"],
  ["Research clarity grows when you read primary papers without checking alerts every page.", "প্রতি পৃষ্ঠায় নোটিফিকেশন না দেখে মূল গবেষণা পত্র পড়লে গবেষণার স্পষ্টতা বাড়ে।", "morning", "study", 2, "research_focus"],
  ["Turn tough syllabus chapters into small, verifiable milestones.", "পাঠ্যসূচির কঠিন অধ্যায়গুলোকে ছোট ছোট পরিমাপযোগ্য ধাপে ভাগ করুন।", "afternoon", "study", 1, "chunking"],
  ["Your GPA and academic confidence follow your daily attendance to your study plan.", "আপনার একাডেমিক ফলাফল ও আত্মবিশ্বাস প্রতিদিনের রুটিন মেনে চলার ওপর নির্ভর করে।", "morning", "study", 2, "academic_discipline"],
  ["Submit clean, thoughtful work early rather than rushing a compromise at 11:58 PM.", "রাত ১১:৫৮-তে তাড়াহুড়ো করে কোনোমতে জমা দেওয়ার চেয়ে আগেভাগেই পরিচ্ছন্ন কাজ শেষ করুন।", "evening", "assignment", 3, "quality_submissions"],
  ["Write the first paragraph or solve the first equation; momentum handles the rest.", "প্রথম অনুচ্ছেদ লিখুন অথবা প্রথম সমীকরণ সমাধান করুন; গতি বাকি কাজ সহজ করে দেবে।", "morning", "assignment", 2, "inertia_breaker"],
  ["Understanding core theory now saves endless rework in advanced courses.", "এখন মূল তত্ত্ব ভালোভাবে বুঝে নিলে পরবর্তী উচ্চতর কোর্সে অযথা পরিশ্রম বাঁচে।", "afternoon", "study", 2, "theory_mastery"],
  ["Every quiet study block builds intellectual stamina you will carry into your career.", "প্রতিটি নীরব পড়াশোনার সেশন আপনার বৌদ্ধিক সহনশীলতা বাড়ায়, যা ক্যারিয়ারেও কাজে লাগবে।", "evening", "study", 2, "stamina"],
  ["Summarize what you studied in your own words before closing your books.", "বই বন্ধ করার আগে যা পড়েছেন তা নিজের ভাষায় সংক্ষেপে লিখে রাখুন।", "night", "study", 1, "consolidation"],
  ["Do not postpone difficult coursework until every easier distraction is exhausted.", "সব সহজ বিভ্রান্তি শেষ না হওয়া পর্যন্ত কঠিন পড়াশোনা ফেলে রাখবেন না।", "afternoon", "assignment", 3, "priority_study"],
  ["Steady academic habits build scholarships, research opportunities, and quiet pride.", "নিয়মিত পড়াশোনার অভ্যাস বৃত্তি, গবেষণার সুযোগ এবং নীরব গর্ব বয়ে আনে।", "morning", "study", 2, "academic_growth"],
  ["Review past mistakes with curiosity; every corrected gap raises your floor.", "অতীতের ভুলগুলো কৌতূহল নিয়ে পর্যালোচনা করুন; প্রতিটি সংশোধন আপনার মান বাড়ায়।", "evening", "study", 2, "feedback_loop"],
  ["Keep your phone in another room during mock exams and timed problem sets.", "মক টেস্ট বা সময়বদ্ধ অনুশীলনের সময় ফোনটি দূরে রাখুন।", "afternoon", "study", 3, "exam_simulation"],
  ["Sleep is when your brain files away complex formulas and concepts—honor your bedtime.", "ঘুমের সময়ই মস্তিষ্ক জটিল সূত্র ও ধারণাগুলো সংরক্ষণ করে—তাই ঘুমানোর সময়কে সম্মান করুন।", "late_night", "study", 1, "sleep_learning"],
  ["If an assignment still remains at 1 AM, plan an early morning block instead of burning out.", "রাত ১টার পরও কাজ বাকি থাকলে শরীর ভেঙে ফেলার চেয়ে ভোরের জন্য পরিকল্পনা করুন।", "late_night", "assignment", 1, "healthy_planning"],
  ["Mastery in COA, algorithms, or mathematics comes from pencil-on-paper persistence.", "কম্পিউটার আর্কিটেকচার, অ্যালগরিদম বা গণিতে দক্ষতা আসে খাতা-কলমে নিবিড় চর্চা থেকে।", "morning", "study", 2, "analytical_rigor"],
  ["Finish the mandatory lab or report before opening video feeds tonight.", "আজ রাতে ভিডিও ফিড খোলার আগে বাধ্যতামূলক ল্যাব বা রিপোর্টটি শেষ করুন।", "night", "assignment", 3, "lab_completion"],
  ["Academic integrity and thorough preparation leave no room for exam-day fear.", "সততা ও নিখুঁত প্রস্তুতি পরীক্ষার দিনের ভয়কে কোনো সুযোগ দেয় না।", "morning", "study", 2, "preparedness"],
  ["Even 40 minutes of focused reading moves your thesis or report forward visibly.", "৪০ মিনিটের মনোযোগী পাঠও আপনার থিসিস বা রিপোর্টকে দৃশ্যমানভাবে এগিয়ে নেয়।", "afternoon", "study", 1, "thesis_progress"],
  ["Do not confuse highlighting notes with actually testing your recall.", "নোট দাগানোকে প্রকৃত মুখস্থ বা বোঝার সাথে গুলিয়ে ফেলবেন না।", "evening", "study", 2, "effective_study"],
  ["Prepare tomorrow's study materials tonight so morning friction drops to zero.", "আজ রাতেই আগামীকালের পড়ার উপকরণ গুছিয়ে রাখুন, যাতে সকালে শুরু করতে কোনো বাধা না থাকে।", "night", "study", 1, "environment_design"],
  ["Consistent daily revision turns intimidating finals into routine checkpoints.", "প্রতিদিনের নিয়মিত পুনরাবৃত্তি ভীতিকর ফাইনাল পরীক্ষাকেও সাধারণ ধাপে পরিণত করে।", "afternoon", "study", 2, "exam_calm"],
  ["Respect your syllabus deadlines the same way engineers respect production milestones.", "ইঞ্জিনিয়াররা যেভাবে প্রোডাকশন মাইলফলক মানেন, ঠিক সেভাবে কোর্সের ডেডলাইন মেনে চলুন।", "morning", "assignment", 2, "professional_habit"],
  ["Close out one study objective before shifting your attention elsewhere.", "অন্যত্র মনোযোগ সরানোর আগে অন্তত একটি পড়ার লক্ষ্য পুরোপুরি শেষ করুন।", "evening", "study", 2, "single_tasking"],
  ["Rest your eyes and mind tonight; crisp morning recall beats groggy midnight hours.", "আজ রাতে চোখ ও মনকে বিশ্রাম দিন; গভীর রাতের ঝিমুনির চেয়ে ভোরের সতেজ স্মৃতি অনেক কার্যকর।", "late_night", "study", 1, "morning_recall"],
  ["Every honest hour at your study table compounds toward graduation and beyond.", "পড়ার টেবিলে কাটানো প্রতিটি সৎ ঘণ্টা স্নাতক এবং তার পরবর্তী জীবনের ভিত্তি শক্ত করে।", "afternoon", "study", 1, "compounding"]
];

const CAT_E: RawTuple[] = [
  ["Long-term ambitions are won through unglamorous Tuesday afternoons.", "দীর্ঘমেয়াদি লক্ষ্য অর্জিত হয় সাধারণ কর্মব্যস্ত বিকেলের নিরলস পরিশ্রমে।", "afternoon", "daily", 2, "patience"],
  ["Do not sacrifice the person you want to become for ten minutes of mindless scrolling.", "দশ মিনিটের অর্থহীন স্ক্রলিংয়ের জন্য আপনি যেমন মানুষ হতে চান, তাকে বিসর্জন দেবেন না।", "evening", "daily", 3, "future_self"],
  ["Build something meaningful enough that your future self thanks today's discipline.", "এমন কিছু অর্থবহ তৈরি করুন, যাতে আপনার ভবিষ্যৎ সত্তা আজকের শৃঙ্খলাকে ধন্যবাদ জানায়।", "morning", "work", 2, "legacy"],
  ["Great goals rarely fail from lack of talent; they fade from unguarded daily habits.", "বড় লক্ষ্যগুলো প্রতিভার অভাবে নয়, বরং অসতর্ক দৈনন্দিন অভ্যাসের কারণে ঝরে যায়।", "afternoon", "daily", 3, "habit_guard"],
  ["Compound growth looks slow in week one and unstoppable in year two.", "চক্রবৃদ্ধি অগ্রগতি প্রথম সপ্তাহে ধীর মনে হলেও দ্বিতীয় বছরে অপ্রতিরোধ্য হয়ে ওঠে।", "morning", "study", 1, "compounding"],
  ["Choose lasting pride over fleeting comfort whenever the two compete.", "স্থায়ী গর্ব ও ক্ষণস্থায়ী আরামের মধ্যে প্রতিযোগিতা হলে সর্বদা স্থায়ী গর্বকে বেছে নিন।", "evening", "daily", 3, "long_view"],
  ["A meaningful career is built brick by brick through consistent daily deliverables.", "অর্থবহ ক্যারিয়ার গড়ে ওঠে প্রতিদিনের ধারাবাহিক কাজের মাধ্যমে, ইটের পর ইট গেঁথে।", "afternoon", "work", 2, "consistency"],
  ["Keep your five-year vision visible when today's task feels repetitive.", "আজকের কাজ একঘেয়ে মনে হলে আপনার পাঁচ বছরের লক্ষ্যটি চোখের সামনে রাখুন।", "morning", "work", 2, "vision"],
  ["Patience paired with daily execution outperforms impatient bursts every time.", "ধৈর্য ও প্রতিদিনের নিয়মিত কাজের সমন্বয় অস্থির তাড়াহুড়োকে সবসময়ই ছাড়িয়ে যায়।", "afternoon", "programming", 2, "patience_execution"],
  ["Reputation is built over years of keeping commitments, starting with today's list.", "সুনাম গড়ে ওঠে বছরের পর বছর প্রতিশ্রুতি রক্ষার মাধ্যমে, যার শুরু আজকের তালিকা থেকে।", "morning", "daily", 2, "reputation"],
  ["Big goals shrink into reach the day you protect two focused hours every morning.", "যেদিন থেকে প্রতিদিন সকালে দুই ঘণ্টা মনোযোগী সময় রক্ষা করবেন, বড় লক্ষ্যও নাগালে চলে আসবে।", "morning", "study", 2, "daily_blocks"],
  ["Measure progress by quarters and years, while executing fiercely in today's hour.", "অগ্রগতি মাপুন মাস ও বছরে, কিন্তু নিষ্ঠার সাথে কাজ করুন আজকের এই ঘণ্টায়।", "afternoon", "work", 2, "zoom_in_out"],
  ["Your long-term dream requires daily proof, not occasional enthusiasm.", "আপনার দীর্ঘমেয়াদি স্বপ্নের জন্য মাঝেমধ্যের উচ্ছ্বাস নয়, প্রতিদিনের প্রমাণ প্রয়োজন।", "evening", "daily", 3, "daily_proof"],
  ["Stay faithful to your craft long after novelty wears off.", "নতুনের উন্মাদনা কেটে যাওয়ার পরও নিজের কাজের প্রতি বিশ্বস্ত থাকুন।", "afternoon", "programming", 2, "grit"],
  ["Every skill you polish today widens the doors open to you tomorrow.", "আজ আপনি যে প্রতিটি দক্ষতা ঘষেমেজে উজ্জ্বল করছেন, তা আগামীকালের নতুন দরজা খুলে দেবে।", "morning", "study", 2, "optionality"],
  ["Resist comparing your chapter two with someone else's chapter twenty; keep building.", "অন্যের বিশতম অধ্যায়ের সাথে নিজের দ্বিতীয় অধ্যায়ের তুলনা না করে নির্মাণ চালিয়ে যান।", "evening", "daily", 1, "self_paced"],
  ["Enduring achievement comes from calm persistence, not burnout sprints.", "স্থায়ী সাফল্য আসে শান্ত অধ্যবসায় থেকে, নিজেকে নিঃশেষ করে দেওয়া দৌড় থেকে নয়।", "night", "work", 1, "endurance"],
  ["Guard your health and sleep so you stay strong enough to reach your long-term vision.", "দীর্ঘমেয়াদি লক্ষ্যে পৌঁছানোর শক্তি ধরে রাখতে আপনার স্বাস্থ্য ও ঘুম রক্ষা করুন।", "late_night", "daily", 1, "longevity"],
  ["Dream boldly in the morning, execute steadily in the afternoon, rest wisely at night.", "সকালে বড় স্বপ্ন দেখুন, বিকেলে স্থিরভাবে কাজ করুন এবং রাতে বুদ্ধিমত্তার সাথে বিশ্রাম নিন।", "late_night", "daily", 1, "rhythm"],
  ["What you repeatedly prioritize shapes the architecture of your life.", "আপনি বারবার যাকে অগ্রাধিকার দেন, সেটিই আপনার জীবনের কাঠামো নির্মাণ করে।", "morning", "daily", 2, "life_design"],
  ["One year of disciplined focus can completely redefine your professional standing.", "এক বছরের সুশৃঙ্খল মনোযোগ আপনার পেশাগত অবস্থান সম্পূর্ণ বদলে দিতে পারে।", "afternoon", "work", 2, "transformation"],
  ["Do not abandon a worthy long-term path just because results take months to compound.", "ফলাফল জমতে কয়েক মাস সময় লাগে বলে একটি মহৎ দীর্ঘমেয়াদি পথ ছেড়ে দেবেন না।", "evening", "study", 2, "perseverance"],
  ["Each completed milestone proves to your mind that your goals are real.", "প্রতিটি সম্পন্ন মাইলফলক আপনার মনকে প্রমাণ করে যে আপনার লক্ষ্যগুলো বাস্তব।", "afternoon", "assignment", 1, "self_efficacy"],
  ["Write work you will be proud to sign your name to five years from now.", "এমন কাজ করুন যাতে পাঁচ বছর পরও নিজের নাম যুক্ত করতে গর্ববোধ করেন।", "morning", "programming", 2, "pride_in_work"],
  ["Keep showing up on low-energy days with scaled, honest effort—never zero.", "শক্তি কম থাকা দিনেও বাস্তবসম্মত সৎ প্রচেষ্টা নিয়ে উপস্থিত থাকুন—কখনোই শূন্য নয়।", "evening", "daily", 1, "non_zero_days"],
  ["Quietly outlast distractions and watch how few competitors remain.", "নীরবে বিভ্রান্তিগুলো কাটিয়ে টিকে থাকুন, দেখবেন খুব কম প্রতিযোগীই অবশিষ্ট আছে।", "afternoon", "work", 2, "staying_power"],
  ["Let tomorrow's rested mind continue the mission you advanced today.", "আজ আপনি যে লক্ষ্যকে এগিয়ে নিয়েছেন, আগামীকালের সতেজ মন যেন তা চালিয়ে নিতে পারে।", "late_night", "work", 1, "continuity"],
  ["Great builders measure success by usefulness and durability, not applause.", "প্রকৃত নির্মাতারা সাফল্য মাপেন কাজের উপযোগিতা ও স্থায়িত্ব দিয়ে, হাততালি দিয়ে নয়।", "morning", "programming", 2, "purpose"],
  ["Protect the silent compounding hours; they hold your entire future leverage.", "নীরব সঞ্চয়ী ঘণ্টাগুলোকে রক্ষা করুন; সেখানেই আপনার ভবিষ্যতের সমস্ত শক্তি নিহিত।", "night", "study", 2, "leverage"],
  ["Tomorrow morning's discipline begins with tonight's decision to rest on time.", "আগামীকাল সকালের শৃঙ্খলা শুরু হয় আজ রাতে সময়মতো ঘুমানোর সিদ্ধান্ত থেকে।", "night", "daily", 2, "sleep_cue"],
  ["Every purposeful step today brings distant ambitions closer to everyday reality.", "আজকের প্রতিটি উদ্দেশ্যমূলক পদক্ষেপ দূরের স্বপ্নকে প্রতিদিনের বাস্তবতায় নিয়ে আসে।", "afternoon", "daily", 1, "realization"]
];

const CAT_F: RawTuple[] = [
  ["Infinite feeds are engineered to borrow your ambition without paying it back.", "অন্তহীন নিউজফিড তৈরি করা হয়েছে আপনার উচ্চাকাঙ্ক্ষা শুষে নেওয়ার জন্য, কোনো প্রতিদান ছাড়াই।", "afternoon", "daily", 3, "attention_defense"],
  ["That scroll will still be there in an hour; your peak focus window will not.", "এক ঘণ্টা পরও ওই স্ক্রলিং পাওয়া যাবে; কিন্তু আপনার সেরা মনোযোগের সময়টি আর থাকবে না।", "morning", "daily", 3, "window_protection"],
  ["Do not trade your career focus for someone else's highlight reel.", "অন্যের সাজানো জীবনের প্রদর্শনীর জন্য আপনার নিজের ক্যারিয়ারের মনোযোগ হারাবেন না।", "afternoon", "work", 3, "comparison_trap"],
  ["Procrastination is rarely laziness; it is avoiding five minutes of starting friction.", "কাজ ফেলে রাখা সাধারণত অলসতা নয়; এটি শুরুর প্রথম পাঁচ মিনিটের জড়তা এড়ানোর চেষ্টা।", "morning", "assignment", 2, "starting_friction"],
  ["Close the distracting app now and give your top priority fifteen honest minutes.", "এখনই বিভ্রান্তিকর অ্যাপটি বন্ধ করুন এবং আপনার প্রধান কাজকে সৎভাবে পনেরো মিনিট দিন।", "afternoon", "study", 3, "fifteen_minute_rule"],
  ["Instant gratification steals tomorrow's peace to buy ten minutes of numbness.", "তাৎক্ষণিক বিনোদন দশ মিনিটের অসারতার বিনিময়ে আগামীকালের প্রশান্তি চুরি করে।", "evening", "daily", 3, "delayed_gratification"],
  ["Every time you resist an impulse click, your willpower muscle grows measurably stronger.", "যতবার আপনি অপ্রয়োজনীয় ক্লিক করার তাগিদ দমন করেন, আপনার ইচ্ছাশক্তি ততই দৃঢ় হয়।", "afternoon", "daily", 2, "self_control"],
  ["Social apps monetize your distraction; FocusTrace protects your output.", "সামাজিক অ্যাপগুলো আপনার বিভ্রান্তি থেকে আয় করে; ফোকাসট্রেস আপনার কাজকে রক্ষা করে।", "morning", "daily", 2, "digital_sovereignty"],
  ["You came here out of habit, not necessity—return to the task waiting for you.", "আপনি প্রয়োজনে নয়, অভ্যাসের বশে এখানে এসেছেন—অপেক্ষমাণ কাজে ফিরে যান।", "afternoon", "work", 3, "habit_interrupt"],
  ["Ask one honest question before opening this feed: will this move me forward today?", "ফিড খোলার আগে নিজেকে একটি সৎ প্রশ্ন করুন: এটি কি আজ আমাকে একটুও এগিয়ে নেবে?", "evening", "daily", 3, "mindful_pause"],
  ["Temporary entertainment fades in minutes; finished milestones stay with you forever.", "ক্ষণস্থায়ী বিনোদন কয়েক মিনিটেই মিলিয়ে যায়; কিন্তু সম্পন্ন কাজ চিরদিন আপনার সাথে থাকে।", "evening", "assignment", 2, "lasting_value"],
  ["Break the autopilot loop: pause, breathe, and pick up your recommended priority.", "স্বয়ংক্রিয় অভ্যাস ভাঙুন: থামুন, শ্বাস নিন এবং প্রস্তাবিত অগ্রাধিকারমূলক কাজটি হাতে নিন।", "afternoon", "daily", 2, "pattern_interrupt"],
  ["Short-form videos fragment the exact attention span required for deep engineering.", "ছোট ভিডিওগুলো গভীর প্রকৌশল কাজের জন্য প্রয়োজনীয় মনোযোগের ক্ষমতা ভেঙে দেয়।", "morning", "programming", 3, "attention_span"],
  ["Finish your mandatory list first; leisure feels ten times cleaner when guilt-free.", "আগে বাধ্যতামূলক তালিকা শেষ করুন; অপরাধবোধহীন অবসর দশগুণ বেশি আনন্দদায়ক।", "evening", "daily", 2, "earned_rest"],
  ["Notifications are other people's priorities interrupting your life's work.", "নোটিফিকেশন হলো অন্যদের অগ্রাধিকার, যা আপনার জীবনের গুরুত্বপূর্ণ কাজে বাধা দেয়।", "afternoon", "work", 2, "notification_hygiene"],
  ["Five unguarded checks become an hour gone—step back into control right now.", "পাঁচবার অসতর্কভাবে দেখা মানেই এক ঘণ্টা শেষ—এখনই নিয়ন্ত্রণ ফিরে নিন।", "afternoon", "daily", 3, "impulse_stop"],
  ["Do not numb tired evenings with endless scrolling; choose real rest instead.", "অন্তহীন স্ক্রলিং দিয়ে ক্লান্ত সন্ধ্যা নষ্ট না করে প্রকৃত বিশ্রাম বেছে নিন।", "night", "daily", 2, "real_rest"],
  ["Late-night scrolling steals tomorrow morning's clarity—put the screen down and sleep.", "গভীর রাতের স্ক্রলিং আগামীকাল সকালের স্বচ্ছতা চুরি করে—স্ক্রিন রেখে ঘুমান।", "late_night", "daily", 2, "sleep_hygiene"],
  ["Nothing in a midnight social feed is worth tomorrow's fatigue.", "মধ্যরাতের সোশ্যাল ফিডের কোনো কিছুই আগামীকালের ক্লান্তির যোগ্য নয়।", "late_night", "daily", 2, "midnight_discipline"],
  ["Replace doom-scrolling with a 25-minute focus sprint and watch stress evaporate.", "অহেতুক স্ক্রলিংয়ের বদলে ২৫ মিনিটের ফোকাস সেশন শুরু করুন, মানসিক চাপ দূর হয়ে যাবে।", "afternoon", "study", 2, "stress_relief"],
  ["Attention is won in the first three seconds of noticing an urge—choose purpose now.", "তাগিদ অনুভব করার প্রথম তিন সেকেন্ডেই মনোযোগের জয় হয়—এখনই লক্ষ্যকে বেছে নিন।", "morning", "daily", 3, "urge_surfing"],
  ["Boredom is the doorway to deep work; do not numb it with a feed.", "একঘেয়েমি হলো গভীর কাজের প্রবেশদ্বার; ফিড দেখে সেটিকে নষ্ট করবেন না।", "afternoon", "programming", 2, "embracing_boredom"],
  ["Your unfinished task is smaller than the anxiety of avoiding it.", "আপনার অসমাপ্ত কাজটি, সেটি এড়িয়ে চলার দুশ্চিন্তার চেয়ে অনেক ছোট।", "evening", "assignment", 2, "anxiety_reduction"],
  ["Log out of distraction for one focused hour and notice how capable you actually feel.", "এক ঘণ্টার জন্য বিভ্রান্তি থেকে দূরে সরে দেখুন আপনি আসলেই কতটা সক্ষম।", "morning", "work", 2, "capability"],
  ["Distraction promises a quick break and delivers an empty afternoon.", "বিভ্রান্তি সামান্য বিরতির প্রতিশ্রুতি দিয়ে পুরো বিকেলটাই শূন্য করে দেয়।", "afternoon", "daily", 3, "false_break"],
  ["Every blocked distraction is quiet oxygen for your deepest ambitions.", "প্রতিটি অবরুদ্ধ বিভ্রান্তি আপনার গভীর উচ্চাকাঙ্ক্ষার জন্য নীরব অক্সিজেন।", "morning", "study", 2, "ambition_space"],
  ["Switch from passive consumer to deliberate creator before closing today.", "আজকের দিন শেষ হওয়ার আগে নিষ্ক্রিয় ভোক্তা থেকে সচেতন নির্মাতায় পরিণত হোন।", "evening", "programming", 2, "creator_mindset"],
  ["Do not negotiate with 'just two minutes'—it rarely stays two minutes.", "'মাত্র দুই মিনিট' এই অজুহাতের সাথে আপস করবেন না—এটি কদাচিৎই দুই মিনিটে থাকে।", "afternoon", "daily", 3, "boundary"],
  ["Put your pending task back in front of you; clarity dissolves temptation.", "আপনার বাকি থাকা কাজটি চোখের সামনে রাখুন; স্পষ্টতাই প্রলোভন দূর করে দেয়।", "night", "assignment", 2, "clarity_over_urge"],
  ["Give your brain silence tonight rather than another algorithmically chosen clip.", "অ্যালগরিদমের বাছাই করা আরেকটি ভিডিওর বদলে আজ রাতে মস্তিষ্ককে নীরবতা দিন।", "late_night", "daily", 1, "mental_silence"],
  ["Discipline feels heavy for thirty seconds and liberating for the rest of the day.", "শৃঙ্খলা শুরুতে ত্রিশ সেকেন্ড কঠিন লাগে, কিন্তু দিনের বাকি সময় মুক্তি এনে দেয়।", "morning", "daily", 2, "liberation"]
];

const CAT_G: RawTuple[] = [
  ["How you spend your first waking hour sets the tone for your entire day.", "ঘুম থেকে ওঠার পর প্রথম ঘণ্টা আপনি কীভাবে কাটান, তা পুরো দিনের সুর বেঁধে দেয়।", "morning", "daily", 2, "morning_tone"],
  ["Win the morning before social media wins your attention.", "সামাজিক মাধ্যম আপনার মনোযোগ দখল করার আগেই সকালটাকে জয় করুন।", "morning", "daily", 3, "first_hour"],
  ["A focused morning study block gives you momentum no afternoon distraction can break.", "সকালের মনোযোগী পড়াশোনা এমন গতি দেয় যা বিকেলের কোনো বিভ্রান্তি ভাঙতে পারে না।", "morning", "study", 2, "early_momentum"],
  ["Leave your phone aside after waking; claim your mind for your own goals first.", "ঘুম থেকে উঠেই ফোন হাতে না নিয়ে প্রথমে নিজের লক্ষ্যগুলোর জন্য মনকে স্থির করুন।", "morning", "daily", 3, "phone_free_morning"],
  ["Morning hours carry the cleanest willpower—spend them on your hardest priority.", "সকালের ঘণ্টাগুলোতে ইচ্ছাশক্তি সবচেয়ে সতেজ থাকে—তা সবচেয়ে কঠিন কাজে ব্যয় করুন।", "morning", "programming", 2, "peak_willpower"],
  ["Start early, finish core work early, and enjoy the rest of your day free of guilt.", "সকালে শুরু করুন, মূল কাজ আগেই শেষ করুন এবং অপরাধবোধ ছাড়াই বাকি দিন উপভোগ করুন।", "morning", "work", 2, "guilt_free_day"],
  ["Consistency at 7:00 AM builds self-mastery that lasts long after graduation.", "সকাল ৭টার ধারাবাহিকতা এমন আত্ম-নিয়ন্ত্রণ গড়ে তোলে যা আজীবন কাজে লাগে।", "morning", "study", 2, "morning_consistency"],
  ["Do not open an endless feed before completing your first 25-minute task.", "প্রথম ২৫ মিনিটের কাজ শেষ করার আগে অন্তহীন নিউজফিড খুলবেন না।", "morning", "daily", 3, "morning_gate"],
  ["Early quietness is a competitive advantage reserved for disciplined minds.", "ভোরের নীরবতা শৃঙ্খলাবদ্ধ মানুষদের জন্য সংরক্ষিত এক বিশেষ সুযোগ।", "morning", "study", 2, "early_advantage"],
  ["Getting up on the first alarm trains your brain to honor commitments immediately.", "প্রথম অ্যালার্মেই উঠে পড়া আপনার মস্তিষ্ককে সাথে সাথে প্রতিশ্রুতি রক্ষার প্রশিক্ষণ দেয়।", "morning", "daily", 2, "alarm_discipline"],
  ["Every snooze steals minutes from your calm morning and adds rush to your noon.", "প্রতিটি স্নুজ আপনার শান্ত সকালের সময় কেড়ে নেয় এবং দুপুরে তাড়াহুড়ো বাড়ায়।", "morning", "daily", 2, "no_snooze"],
  ["One completed task before noon proves you run your day, not your notifications.", "দুপুরের আগে একটি কাজ শেষ করা প্রমাণ করে যে আপনার দিন আপনি চালান, নোটিফিকেশন নয়।", "morning", "assignment", 2, "morning_win"],
  ["Drink water, review today's A* plan, and begin your primary work block.", "পানি পান করুন, আজকের পরিকল্পিত রুটিন দেখুন এবং আপনার প্রধান কাজের ব্লক শুরু করুন।", "morning", "work", 1, "morning_ritual"],
  ["Morning coding and reading feel lighter because mental clutter hasn't piled up yet.", "সকালের কোডিং ও পড়াশোনা সহজ লাগে কারণ তখনও দিনের মানসিক জঞ্জাল জমে ওঠেনি।", "morning", "programming", 1, "fresh_cognition"],
  ["Make the morning count; you can rarely recover a wasted morning by evening.", "সকালটাকে কাজে লাগান; নষ্ট হওয়া সকাল সন্ধ্যা নাগাদ খুব কমই পুষিয়ে নেওয়া যায়।", "morning", "daily", 3, "morning_leverage"],
  ["Protect the first ninety minutes of your morning like an unbreakable appointment.", "সকালের প্রথম নব্বই মিনিটকে একটি অবিচ্ছেদ্য গুরুত্বপূর্ণ সাক্ষাতের মতো রক্ষা করুন।", "morning", "work", 2, "golden_ninety"],
  ["Today is fresh and unwritten—start it with creation rather than consumption.", "আজকের দিনটি সতেজ ও অলিখিত—ভোগের বদলে সৃষ্টির মাধ্যমে এর সূচনা করুন।", "morning", "programming", 2, "create_first"],
  ["Your morning discipline decides whether evening feels peaceful or frantic.", "আপনার সকালের শৃঙ্খলাই ঠিক করে দেয় সন্ধ্যাটা শান্ত হবে নাকি অস্থির।", "morning", "daily", 2, "downstream_calm"],
  ["Start your toughest assignment while the world is still quiet.", "পৃথিবী যখন এখনো শান্ত, তখনই আপনার সবচেয়ে কঠিন অ্যাসাইনমেন্ট শুরু করুন।", "morning", "assignment", 2, "quiet_start"],
  ["Small morning victories build unshakable momentum for the entire week.", "সকালের ছোট ছোট জয় পুরো সপ্তাহের জন্য অটল গতি তৈরি করে।", "morning", "daily", 1, "weekly_tone"],
  ["Choose a sharp morning routine over random wake-up drifting.", "এলোমেলোভাবে ঘুম থেকে ওঠার চেয়ে একটি সুনির্দিষ্ট সকালের রুটিন বেছে নিন।", "morning", "daily", 2, "routine_structure"],
  ["If you stumbled yesterday, this morning is a clean slate—execute the next block.", "গতকাল পিছিয়ে পড়লে আজ সকাল একটি নতুন সুযোগ—পরবর্তী কাজের ব্লকটি শুরু করুন।", "morning", "daily", 1, "fresh_start"],
  ["Keep morning browser tabs strictly limited to your active task.", "সকালে ব্রাউজারের ট্যাবগুলো কেবল আপনার চলমান কাজের মধ্যেই সীমাবদ্ধ রাখুন।", "morning", "study", 2, "tab_discipline"],
  ["Early discipline buys freedom for creativity, rest, and balanced living later.", "সকালের শৃঙ্খলা দিনের পরের ভাগে সৃজনশীলতা, বিশ্রাম ও ভারসাম্যপূর্ণ জীবনের স্বাধীনতা এনে দেয়।", "morning", "work", 1, "balanced_life"],
  ["Step out of bed with purpose; your goals are waiting for your first focused hour.", "উদ্দেশ্য নিয়ে বিছানা ছাড়ুন; আপনার লক্ষ্যগুলো আপনার প্রথম মনোযোগী ঘণ্টার অপেক্ষায় আছে।", "morning", "daily", 2, "wake_purpose"],
  ["Build a morning you do not have to recover from at midday.", "এমন একটি সকাল গড়ুন যার ক্লান্তি দুপুরেই কাটাতে না হয়।", "morning", "daily", 1, "clean_morning"],
  ["Finish one meaningful study milestone before checking afternoon messages.", "দুপুরের বার্তা দেখার আগে অন্তত একটি অর্থবহ পড়ার মাইলফলক শেষ করুন।", "afternoon", "study", 2, "carryover_discipline"],
  ["Consistent wake times stabilize energy, mood, and cognitive speed all day.", "নিয়মিত একই সময়ে ঘুম থেকে ওঠা সারাদিনের শক্তি, মন ও চিন্তার গতি স্থিতিশীল রাখে।", "morning", "daily", 1, "circadian_rhythm"],
  ["Set tomorrow's alarm tonight with a clear first morning task already chosen.", "সকালের প্রথম কাজটি আগেই ঠিক করে আজ রাতে আগামীকালের অ্যালার্ম সেট করুন।", "night", "daily", 1, "eve_preparation"],
  ["Honor your sleep tonight so you wake up ready to own the morning.", "আজ রাতে ঘুমকে সম্মান করুন, যাতে সকালে উঠেই দিনটি জয় করার জন্য প্রস্তুত থাকেন।", "late_night", "daily", 1, "morning_readiness"],
  ["Waking up with intention is the quiet superpower behind consistent achievers.", "উদ্দেশ্য নিয়ে ঘুম থেকে ওঠাই নিয়মিত সফল মানুষদের নীরব শক্তি।", "morning", "work", 2, "intention"]
];

const CAT_H: RawTuple[] = [
  ["Use the evening to close open loops, not to open new distractions.", "সন্ধ্যা ব্যবহার করুন অসমাপ্ত কাজ গুটিয়ে নিতে, নতুন বিভ্রান্তির দরজা খুলতে নয়।", "evening", "daily", 2, "loop_closure"],
  ["An hour of focused evening cleanup protects your sleep from tomorrow's panic.", "সন্ধ্যার এক ঘণ্টা মনোযোগী কাজ আগামীকালের আতঙ্ক থেকে আপনার ঘুমকে রক্ষা করে।", "evening", "assignment", 2, "peaceful_sleep"],
  ["Review what you accomplished today before judging what remains unfinished.", "কী বাকি আছে তা বিচার করার আগে আজ কী কী সম্পন্ন করেছেন তা পর্যালোচনা করুন।", "evening", "daily", 1, "daily_review"],
  ["Finish your highest-priority pending task now and end the evening cleanly.", "এখনই সবচেয়ে জরুরি বাকি কাজটি শেষ করে সন্ধ্যাটি পরিচ্ছন্নভাবে সম্পন্ন করুন।", "evening", "work", 3, "clean_finish"],
  ["Do not let tired evening scrolling eat the rest your body needs tonight.", "ক্লান্ত সন্ধ্যার স্ক্রলিংকে আপনার শরীরের প্রয়োজনীয় রাতের বিশ্রাম নষ্ট করতে দেবেন না।", "night", "daily", 2, "sleep_defense"],
  ["Prepare tomorrow's top three tasks tonight so morning starts without hesitation.", "আজ রাতেই আগামীকালের শীর্ষ তিনটি কাজ ঠিক করে রাখুন, যাতে সকালে দ্বিধা না থাকে।", "night", "daily", 1, "next_day_prep"],
  ["Evenings are for finishing realistic priorities and winding down with dignity.", "সন্ধ্যা হলো বাস্তবসম্মত অগ্রাধিকারগুলো শেষ করে মর্যাদার সাথে দিন শেষ করার সময়।", "evening", "daily", 2, "evening_dignity"],
  ["Avoid starting new entertainment marathons past 9 PM when tasks remain open.", "কাজ বাকি থাকা অবস্থায় রাত ৯টার পর নতুন বিনোদনের ধারাবাহিক দেখা শুরু করবেন না।", "night", "daily", 3, "night_boundary"],
  ["If everything cannot fit tonight, complete one critical piece and reschedule the rest.", "আজ রাতে সবকিছু শেষ করা সম্ভব না হলে একটি জরুরি অংশ শেষ করে বাকিটা পুনর্নির্ধারণ করুন।", "night", "assignment", 2, "realistic_triage"],
  ["Shutting down screens on time is an elite productivity habit, not a weakness.", "সময়মতো স্ক্রিন বন্ধ করা কোনো দুর্বলতা নয়, এটি একটি উন্নত উৎপাদনশীল অভ্যাস।", "late_night", "daily", 1, "digital_sunset"],
  ["Sleep deprivation weakens tomorrow's focus far more than rescheduling one optional task.", "একটি ঐচ্ছিক কাজ পরদিনে সরানোর চেয়ে ঘুমের অভাব আগামীকালের মনোযোগকে বহুগুণ বেশি ক্ষতিগ্রস্ত করে।", "late_night", "daily", 1, "no_sleep_deprivation"],
  ["Recognize when the day is done: log your progress, protect your sleep, and reset.", "দিন কখন শেষ হয়েছে তা বুঝুন: অগ্রগতি নথিভুক্ত করুন, ঘুম রক্ষা করুন এবং নতুন করে শুরু করুন।", "late_night", "daily", 1, "healthy_reset"],
  ["Unfinished work feels twice as heavy at 1 AM; stop, rest, and attack it fresh at 7 AM.", "রাত ১টায় অসমাপ্ত কাজ দ্বিগুণ ভারী মনে হয়; থামুন, বিশ্রাম নিন এবং সকাল ৭টায় সতেজ হয়ে সমাধান করুন।", "late_night", "study", 1, "smart_recovery"],
  ["Never trade seven hours of restorative sleep for two hours of foggy half-attention.", "দুই ঘণ্টার ঝাপসা অর্ধ-মনোযোগের বিনিময়ে সাত ঘণ্টার সতেজ ঘুম কখনো বিসর্জন দেবেন না।", "late_night", "work", 1, "sleep_value"],
  ["Wrap up today's study notes in twenty calm minutes, then close your desk for the night.", "শান্তভাবে বিশ মিনিটে আজকের পড়ার নোট গুছিয়ে রাতের মতো টেবিল বন্ধ করুন।", "night", "study", 2, "desk_closure"],
  ["Evening discipline turns scattered effort into measurable daily completion.", "সন্ধ্যার শৃঙ্খলা বিক্ষিপ্ত প্রচেষ্টাকে পরিমাপযোগ্য দৈনিক সাফল্যে পরিণত করে।", "evening", "daily", 2, "evening_execution"],
  ["Check your pending deadline list once at 6 PM while there is still time to act.", "কাজ করার মতো যথেষ্ট সময় থাকতেই সন্ধ্যা ৬টায় আপনার বাকি ডেডলাইনের তালিকা একবার দেখে নিন।", "evening", "assignment", 2, "evening_checkpoint"],
  ["Trade late-evening autoplay for thirty minutes of quiet career preparation.", "সন্ধ্যার পরের অটোপ্লে ভিডিওর বদলে ত্রিশ মিনিট নীরব ক্যারিয়ার প্রস্তুতি নিন।", "evening", "programming", 3, "evening_upgrade"],
  ["A consistent bedtime is the hidden engine behind high discipline scores.", "নিয়মিত সময়ে ঘুমাতে যাওয়াই উচ্চ শৃঙ্খলা স্কোরের অদৃশ্য চালিকাশক্তি।", "night", "daily", 1, "sleep_consistency"],
  ["Close out the evening proud of what you moved forward today.", "আজ আপনি যে কাজগুলো এগিয়ে নিয়েছেন তার জন্য গর্ব নিয়ে সন্ধ্যা শেষ করুন।", "evening", "work", 1, "satisfaction"],
  ["Do not open social feeds right before bed; they keep an already tired mind wired.", "ঘুমানোর ঠিক আগে সোশ্যাল ফিড খুলবেন না; এতে ক্লান্ত মন আরও অস্থির হয়ে থাকে।", "late_night", "daily", 2, "pre_sleep_calm"],
  ["Let your last action before sleep be calm planning, not endless scrolling.", "ঘুমের আগে আপনার শেষ কাজ যেন অন্তহীন স্ক্রলিং নয়, শান্ত পরিকল্পনা হয়।", "night", "daily", 2, "night_routine"],
  ["If you missed an afternoon goal, salvage the evening with one focused 30-minute win.", "বিকেলের কোনো লক্ষ্য মিস হলে একটি ৩০ মিনিটের মনোযোগী জয়ে সন্ধ্যাটাকে উদ্ধার করুন।", "evening", "daily", 2, "evening_salvage"],
  ["Responsible time management knows both when to work hard and when to power down.", "দায়িত্বশীল সময় ব্যবস্থাপনা জানে কখন কঠোর পরিশ্রম করতে হবে এবং কখন বিশ্রাম নিতে হবে।", "late_night", "daily", 1, "balanced_discipline"],
  ["Tomorrow's energy is already being built by how gently you end tonight.", "আজ রাতটি আপনি কতটা শান্তভাবে শেষ করছেন তার ওপর আগামীকালের শক্তি নির্ভর করছে।", "late_night", "daily", 1, "energy_recharge"],
  ["Finish small administrative tasks in the evening so your morning stays pure for deep work.", "সকালে গভীর কাজের জন্য সময় বাঁচাতে ছোটখাটো কাজগুলো সন্ধ্যায় সেরে রাখুন।", "evening", "work", 2, "admin_batching"],
  ["Review your FocusTrace analytics tonight to learn without self-judgment.", "নিজেকে দোষারোপ না করে শেখার জন্য আজ রাতে আপনার ফোকাসট্রেস বিশ্লেষণ দেখুন।", "night", "daily", 1, "reflection"],
  ["Set your devices to quiet mode at night; your focus and sleep deserve protection.", "রাতে আপনার ডিভাইসগুলো সাইলেন্ট মোডে রাখুন; আপনার মনোযোগ ও ঘুম সুরক্ষার দাবিদার।", "night", "daily", 2, "device_quiet"],
  ["Complete one realistic evening milestone, celebrate honesty, and rest well.", "সন্ধ্যার একটি বাস্তবসম্মত লক্ষ্য পূর্ণ করুন, সৎ প্রচেষ্টাকে সম্মান দিন এবং ভালোভাবে ঘুমান।", "night", "study", 1, "realistic_evening"],
  ["Goodnight habits build great morning minds.", "রাতের সুন্দর অভ্যাসই তৈরি করে সকালের সতেজ ও তীক্ষ্ণ মন।", "late_night", "daily", 1, "sleep_to_focus"],
  ["Put unfinished stress on tomorrow's A* schedule and give yourself permission to sleep.", "অসমাপ্ত কাজের চাপ আগামীকালের পরিকল্পনায় রেখে এখন নিজেকে ঘুমানোর অনুমতি দিন।", "late_night", "daily", 1, "guilt_free_sleep"]
];

function buildCategory(
  categoryCode: SeedQuoteItem['categoryCode'],
  categorySlug: SeedQuoteItem['categorySlug'],
  rows: RawTuple[]
): SeedQuoteItem[] {
  return rows.map((row, idx) => ({
    code: `FT-${categoryCode}${String(idx + 1).padStart(2, '0')}`,
    textEn: row[0],
    textBn: row[1],
    categoryCode,
    categorySlug,
    timeframe: row[2],
    relatedTaskType: row[3],
    intensity: row[4],
    careerRelevance: row[5]
  }));
}

export const MOTIVATIONAL_QUOTES_SEED: SeedQuoteItem[] = [
  ...buildCategory('A', 'career_development', CAT_A),
  ...buildCategory('B', 'time_management', CAT_B),
  ...buildCategory('C', 'programming_tech', CAT_C),
  ...buildCategory('D', 'academic_success', CAT_D),
  ...buildCategory('E', 'long_term_goals', CAT_E),
  ...buildCategory('F', 'overcoming_distractions', CAT_F),
  ...buildCategory('G', 'morning_discipline', CAT_G),
  ...buildCategory('H', 'evening_discipline', CAT_H)
];
