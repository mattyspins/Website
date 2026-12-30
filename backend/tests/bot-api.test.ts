import express from 'express';
import { Server } from 'http';

jest.mock('@/config/database', () => ({
  prisma: {
        user: {
      findUnique: jest.fn()
    },
    razedDailyWager: {
      findMany: jest.fn()
    }
  }
}));

jest.mock('@/config/rateLimit', () => ({
  __esModule: true,
  default: () => (_req: any, _res: any, next: any) => next()
}));

jest.mock('@/middleware/errorHandler', () => ({
  asyncHandler: (fn: any) => (req: any, res: any, next: any) =>
    Promise.resolve(fn(req, res, next)).catch(next)
}));

import { prisma } from '@/config/database';
import { ticketBotRoutes } from '@/services/tickets/botRoutes';

const key = 'dummy-test-key-'.repeat(4);
const discordId = '123456789012345678';
const lookup = prisma.user.findUnique as jest.Mock;

let server: Server;
let base: string;

const originalKey = process.env.DISCORD_BOT_API_KEY;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/discord-bot', ticketBotRoutes);

  await new Promise<void>(resolve => {
    server = app.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address() as { port: number };
  base = `http://127.0.0.1:${address.port}/api/discord-bot`;
});

beforeEach(() => {
  process.env.DISCORD_BOT_API_KEY = key;
  lookup.mockReset();
});

afterAll(async () => {
  if (originalKey === undefined) {
    delete process.env.DISCORD_BOT_API_KEY;
  } else {
    process.env.DISCORD_BOT_API_KEY = originalKey;
  }

  await new Promise<void>(resolve => {
    server.close(() => resolve());
  });
});

function account(id: string, token = key) {
  return fetch(base + '/account', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ discordId: id })
  });
}

test('Missing API key rejected', async () => {
  const res = await fetch(base + '/health');
  expect(res.status).toBe(401);
});

test('Incorrect API key rejected', async () => {
  const res = await account(discordId, 'wrong-key');
  expect(res.status).toBe(401);
  expect(lookup).not.toHaveBeenCalled();
});

test('Correct API key accepted', async () => {
  const res = await fetch(base + '/health', {
    headers: { Authorization: 'Bearer ' + key }
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    success: true,
    mode: 'read-only'
  });
});

test('Unconfigured API disabled', async () => {
  delete process.env.DISCORD_BOT_API_KEY;
  const res = await account(discordId);
  expect(res.status).toBe(503);
  expect(lookup).not.toHaveBeenCalled();
});

test('Invalid Discord ID rejected', async () => {
  const res = await account('invalid');
  expect(res.status).toBe(400);
  expect(lookup).not.toHaveBeenCalled();
});

test('Unknown account handled', async () => {
  lookup.mockResolvedValue(null);
  const res = await account(discordId);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    success: true,
    accountFound: false
  });
});

test('Linked casino username detected', async () => {
  lookup.mockResolvedValue({
    id: 'dummy-user',
    rainbetUsername: 'dummy-player'
  });

  const res = await account(discordId);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    success: true,
    accountFound: true,
    casinoUsernamePresent: true
  });

  expect(lookup).toHaveBeenCalledWith({
    where: { discordId },
    select: { id: true, rainbetUsername: true }
  });
});

test('Missing casino username detected', async () => {
  lookup.mockResolvedValue({
    id: 'dummy-user',
    rainbetUsername: null
  });

  const res = await account(discordId);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    success: true,
    accountFound: true,
    casinoUsernamePresent: false
  });
});

describe('Wagering API', () => {
  const wagers = prisma.razedDailyWager.findMany as jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: [
      'nextTick', 'setImmediate', 'clearImmediate',
      'setTimeout', 'clearTimeout',
      'setInterval', 'clearInterval', 'performance'
    ] });
    jest.setSystemTime(new Date('2027-01-03T12:00:00Z'));

    wagers.mockReset();
    lookup.mockResolvedValue({
      id: 'dummy-user',
      rainbetUsername: 'dummy-player'
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function request(id = discordId, token = key) {
    return fetch(base + '/wagering', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ discordId: id })
    });
  }

  function row(date: string, amount: number,
    updatedAt = '2027-01-03T11:55:00Z') {
    return {
      date: new Date(date + 'T00:00:00Z'),
      amount,
      updatedAt: new Date(updatedAt)
    };
  }

  test('Unauthorized wagering request rejected', async () => {
    const res = await request(discordId, 'wrong-key');
    expect(res.status).toBe(401);
    expect(lookup).not.toHaveBeenCalled();
    expect(wagers).not.toHaveBeenCalled();
  });

  test('Invalid Discord ID rejected', async () => {
    const res = await request('invalid');
    expect(res.status).toBe(400);
    expect(wagers).not.toHaveBeenCalled();
  });

  test('Unknown website account handled', async () => {
    lookup.mockResolvedValue(null);
    const res = await request();
    const data = await res.json() as any;
    expect(res.status).toBe(200);
    expect(data.accountFound).toBe(false);
    expect(data.requiresManualReview).toBe(true);
    expect(wagers).not.toHaveBeenCalled();
  });

  test('Unlinked casino account handled', async () => {
    lookup.mockResolvedValue({
      id: 'dummy-user',
      rainbetUsername: null
    });

    const res = await request();
    const data = await res.json() as any;
    expect(data.accountFound).toBe(true);
    expect(data.casinoUsernamePresent).toBe(false);
    expect(wagers).not.toHaveBeenCalled();
  });

  test('Correct totals across month and year boundary', async () => {
    wagers.mockResolvedValue([
      row('2026-12-01', 500),
      row('2026-12-28', 100),
      row('2026-12-31', 200),
      row('2027-01-01', 300),
      row('2027-01-02', 400),
      row('2027-01-03', 50.25)
    ]);

    const res = await request();
    const data = await res.json() as any;

    expect(res.status).toBe(200);
    expect(data.lastSevenDays.wageredCents).toBe(105025);
    expect(data.currentMonth.wageredCents).toBe(75025);
    expect(data.previousMonth.wageredCents).toBe(80000);
    expect(data.lastSevenDays.missingDays).toBe(2);
    expect(data.potentiallyStale).toBe(false);
    expect(data.verified).toBe(false);
    expect(data.requiresManualReview).toBe(true);

    expect(wagers).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'dummy-user',
          date: {
            gte: new Date('2026-12-01T00:00:00Z'),
            lt: new Date('2027-01-04T00:00:00Z')
          }
        }
      })
    );
  });

  test('Missing records are not treated as zero', async () => {
    wagers.mockResolvedValue([]);

    const res = await request();
    const data = await res.json() as any;

    expect(data.lastSevenDays.wageredCents).toBeNull();
    expect(data.currentMonth.wageredCents).toBeNull();
    expect(data.previousMonth.wageredCents).toBeNull();
    expect(data.lastSevenDays.missingDays).toBe(7);
    expect(data.potentiallyStale).toBe(true);
  });

  test('Recorded zero is distinguished from missing data', async () => {
    wagers.mockResolvedValue([
      row('2027-01-03', 0)
    ]);

    const res = await request();
    const data = await res.json() as any;

    expect(data.currentMonth.wageredCents).toBe(0);
    expect(data.currentMonth.recordedDays).toBe(1);
    expect(data.currentMonth.missingDays).toBe(2);
    expect(data.requiresManualReview).toBe(true);
  });

  test.each([
    ['2027-03-28T00:59:00Z', '2027-03-22', '2027-03-01'],
    ['2027-03-28T01:01:00Z', '2027-03-22', '2027-03-01'],
    ['2027-06-30T23:30:00Z', '2027-06-24', '2027-06-01'],
    ['2027-07-01T00:00:00Z', '2027-06-25', '2027-07-01'],
    ['2027-10-31T00:59:00Z', '2027-10-25', '2027-10-01'],
    ['2027-10-31T01:01:00Z', '2027-10-25', '2027-10-01']
  ])('matches production UTC windows at %s', async (instant, start, month) => {
    jest.setSystemTime(new Date(instant));
    wagers.mockResolvedValue([row(instant.slice(0, 10), 19.99, instant)]);
    const data = await (await request()).json() as any;
    expect(data.timezone).toBe('UTC');
    expect(data.currentMonth).toMatchObject({ startDate: month, wageredCents: 1999 });
    expect(data.lastSevenDays).toMatchObject({
      startDate: start, expectedDays: 7, wageredCents: 1999
    });
  });

  test('leap day counts and future timestamps cannot prove freshness', async () => {
    jest.setSystemTime(new Date('2028-03-01T12:00:00Z'));
    wagers.mockResolvedValue([
      row('2028-02-29', 0.01),
      row('2028-03-01', 0.02, '2028-03-01T12:01:00Z')
    ]);
    const data = await (await request()).json() as any;
    expect(data.previousMonth.expectedDays).toBe(29);
    expect(data.lastSevenDays.wageredCents).toBe(3);
    expect(data.potentiallyStale).toBe(true);
  });
  test('Outdated wagering data flagged', async () => {
    wagers.mockResolvedValue([
      row('2027-01-03', 100, '2027-01-03T11:30:00Z')
    ]);

    const res = await request();
    const data = await res.json() as any;

    expect(data.potentiallyStale).toBe(true);
    expect(data.requiresManualReview).toBe(true);
  });
});