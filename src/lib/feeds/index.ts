import { llmQuotasFeed } from './llm-quotas';
import type { ServerFeed } from './types';

/** Every server-side feed, one entry per /api/feeds/<id> route. */
export const feeds: readonly ServerFeed<unknown>[] = [llmQuotasFeed];

export function feedById(id: string): ServerFeed<unknown> | undefined {
  return feeds.find((feed) => feed.id === id);
}
