import express from 'express';
import { Server } from 'http';

jest.mock('@/config/database', () => ({
  prisma: {
    user: {
      findUnique: jest.fn()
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