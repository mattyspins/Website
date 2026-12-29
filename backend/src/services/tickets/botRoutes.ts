import { Router } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import { prisma } from '@/config/database';
import { asyncHandler } from '@/middleware/errorHandler';
import rateLimit from '@/config/rateLimit';

export const ticketBotRoutes = Router();

ticketBotRoutes.use(
  rateLimit({ windowMs: 60000, max: 30 })
);

ticketBotRoutes.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');

  const secret = process.env.DISCORD_BOT_API_KEY;
  const supplied = req.get('Authorization') || '';

  if (!secret || secret.length < 32) {
    res.status(503).json({
      success: false,
      error: 'Bot API unavailable'
    });
    return;
  }

  const hash = (value: string) =>
    createHash('sha256').update(value).digest();

  if (!timingSafeEqual(
    hash(supplied),
    hash('Bearer ' + secret)
  )) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized'
    });
    return;
  }

  next();
});

ticketBotRoutes.get('/health', (_req, res) => {
  res.json({
    success: true,
    mode: 'read-only'
  });
});

ticketBotRoutes.post('/account', asyncHandler(async (req, res) => {
  const discordId = req.body?.discordId;

  if (
    typeof discordId !== 'string' ||
    !/^\d{17,20}$/.test(discordId)
  ) {
    res.status(400).json({
      success: false,
      error: 'Invalid Discord ID'
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { discordId },
    select: {
      id: true,
      rainbetUsername: true
    }
  });

  if (!user) {
    res.json({
      success: true,
      accountFound: false
    });
    return;
  }

  res.json({
    success: true,
    accountFound: true,
    casinoUsernamePresent: Boolean(user.rainbetUsername)
  });
}));

ticketBotRoutes.post('/wagering', asyncHandler(async (req, res) => {
  const discordId = req.body?.discordId;

  if (typeof discordId !== 'string' || !/^\d{17,20}$/.test(discordId)) {
    res.status(400).json({
      success: false,
      error: 'Invalid Discord ID'
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { discordId },
    select: {
      id: true,
      rainbetUsername: true
    }
  });

  if (!user || !user.rainbetUsername) {
    res.json({
      success: true,
      accountFound: Boolean(user),
      casinoUsernamePresent: false,
      verified: false,
      requiresManualReview: true
    });
    return;
  }

  const now = new Date();
  const dayMs = 86400000;
  const today = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  ));

  const tomorrow = new Date(today.getTime() + dayMs);
  const weekStart = new Date(today.getTime() - 6 * dayMs);

  const monthStart = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    1
  ));

  const previousMonthStart = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth() - 1,
    1
  ));

  const earliest = new Date(Math.min(
    weekStart.getTime(),
    previousMonthStart.getTime()
  ));

  const rows = await prisma.razedDailyWager.findMany({
    where: {
      userId: user.id,
      date: {
        gte: earliest,
        lt: tomorrow
      }
    },
    select: {
      date: true,
      amount: true,
      updatedAt: true
    },
    orderBy: { date: 'asc' }
  });

  function summarize(start: Date, end: Date) {
    const records = rows.filter(
      r => r.date >= start && r.date < end
    );

    const expectedDays =
      (end.getTime() - start.getTime()) / dayMs;

    const total = records.length
      ? records.reduce(
          (sum, r) => sum + Math.round(Number(r.amount) * 100),
          0
        )
      : null;

    return {
      startDate: start.toISOString().slice(0, 10),
      endDateExclusive: end.toISOString().slice(0, 10),
      wageredCents: total,
      recordedDays: records.length,
      expectedDays,
      missingDays: expectedDays - records.length
    };
  }

  const todayRow = rows.find(
    r => r.date.getTime() === today.getTime()
  );

  const ageMinutes = todayRow
    ? (now.getTime() - todayRow.updatedAt.getTime()) / 60000
    : null;

  res.json({
    success: true,
    accountFound: true,
    casinoUsernamePresent: true,
    currency: 'USD',
    timezone: 'UTC',
    checkedAt: now.toISOString(),
    lastSevenDays: summarize(weekStart, tomorrow),
    currentMonth: summarize(monthStart, tomorrow),
    previousMonth: summarize(previousMonthStart, monthStart),
    todayRecordUpdatedAt: todayRow?.updatedAt.toISOString() ?? null,
    potentiallyStale: ageMinutes === null || ageMinutes > 15 || ageMinutes < 0,
    verified: false,
    requiresManualReview: true
  });
}));