import type { Context } from 'hono';

import type { App, AppEnv, Deps } from './context';
import { readBody } from './context';
import { groqJson } from './groq';
import { ok } from './http';
import {
  BREAKDOWN_SYSTEM_PROMPT,
  QUESTIONS_SYSTEM_PROMPT,
  breakdownUserMessage,
  noteSystemPrompt,
  noteUserMessage,
  questionsUserMessage,
} from './prompts';
import { consumeRateLimit, limitError, nextUtcMidnight, parseLimit, utcDay } from './ratelimit';
import {
  breakdownRequest,
  groqNote,
  groqQuestions,
  groqSubtasks,
  normalizeQuestions,
  normalizeSubtasks,
  noteRequest,
  questionsRequest,
} from './schema';

const AI_COUNTER_TTL = 172_800;
// Note answers are longer than a checklist.
const NOTE_TIMEOUT_MS = 15_000;
const NOTE_MAX_TOKENS = 3000;

export function registerAiRoutes(app: App, deps: Deps) {
  // One counter for every kind of AI request.
  const countAgainstDailyLimit = async (c: Context<AppEnv>) => {
    const uid = c.get('uid');
    const now = deps.now();
    const limit = parseLimit(c.env.AI_DAILY_LIMIT, 20);
    const result = await consumeRateLimit(
      c.env.SYNCORE_KV,
      `ratelimit:ai:${uid}:${utcDay(now)}`,
      limit,
      AI_COUNTER_TTL,
      nextUtcMidnight(now),
      now,
      (event) => deps.log({ level: 'warn', requestId: c.get('requestId'), uidHash: c.get('uidHash'), event }),
    );
    if (!result.allowed) {
      throw limitError('AI_DAILY_LIMIT_REACHED', 'Daily AI limit reached', result.retryAfterSeconds);
    }
  };

  // API-2: counts one breakdown start per call against the daily limit.
  app.post('/v1/ai/questions', async (c) => {
    const body = await readBody(c, questionsRequest);
    await countAgainstDailyLimit(c);
    const raw = await groqJson(
      { apiKey: c.env.GROQ_API_KEY, model: c.env.GROQ_MODEL, fetchImpl: deps.fetchImpl },
      QUESTIONS_SYSTEM_PROMPT,
      questionsUserMessage(body.task),
      groqQuestions,
    );
    return c.json(ok({ questions: normalizeQuestions(raw) }));
  });

  // API-3: no rate increment; the start was counted at API-2.
  app.post('/v1/ai/breakdown', async (c) => {
    const body = await readBody(c, breakdownRequest);
    const raw = await groqJson(
      { apiKey: c.env.GROQ_API_KEY, model: c.env.GROQ_MODEL, fetchImpl: deps.fetchImpl },
      BREAKDOWN_SYSTEM_PROMPT,
      breakdownUserMessage(body),
      groqSubtasks,
    );
    return c.json(ok({ subtasks: normalizeSubtasks(raw) }));
  });

  // API-10: one action on note text. Counts against the same daily limit as API-2.
  app.post('/v1/ai/note', async (c) => {
    const body = await readBody(c, noteRequest);
    await countAgainstDailyLimit(c);
    const raw = await groqJson(
      {
        apiKey: c.env.GROQ_API_KEY,
        model: c.env.GROQ_MODEL,
        fetchImpl: deps.fetchImpl,
        timeoutMs: NOTE_TIMEOUT_MS,
        maxTokens: NOTE_MAX_TOKENS,
      },
      noteSystemPrompt(body.action),
      noteUserMessage(body.text),
      groqNote,
    );
    return c.json(ok({ text: raw.text }));
  });
}
