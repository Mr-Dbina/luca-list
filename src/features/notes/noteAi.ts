import { AppError } from '@/lib/errors';
import { copy } from '@/lib/copy';
import { callWorker, type WorkerRequest } from '@/lib/worker';

export const NOTE_ACTIONS = ['generate', 'summarize', 'rewrite', 'explain', 'organize'] as const;
export type NoteAction = (typeof NOTE_ACTIONS)[number];

// The Worker's limit for one request.
export const NOTE_AI_MAX = 8000;

// API-10. For `generate`, `text` is what the person asked for; otherwise it is the note text to work on.
export async function askNoteAi(
  action: NoteAction,
  text: string,
  options: Pick<WorkerRequest, 'signal' | 'fetchImpl'> = {},
): Promise<string> {
  try {
    const data = await callWorker<{ text?: unknown }>('/v1/ai/note', {
      ...options,
      body: { action, text },
      // The Worker may try the AI service twice, 15 s each.
      timeoutMs: 35_000,
    });
    if (typeof data?.text === 'string' && data.text.trim()) return data.text;
  } catch (error) {
    // The shared messages for these talk about a task.
    const code = error instanceof AppError ? error.code : '';
    if (code !== 'AI_UNAVAILABLE' && code !== 'INTERNAL_ERROR' && code !== 'NOT_FOUND') throw error;
  }
  throw new AppError('AI_UNAVAILABLE', copy.notes.ai.failed, true);
}
