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