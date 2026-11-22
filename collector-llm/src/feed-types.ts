/**
 * The collector produces a serializable snapshot for the player's HTTP proxy.
 */
export interface ServerFeed<T> {
  /** Key for the collector's snapshot cache. */
  id: string;
  /**
   * Server-side refresh floor: browsers may poll as often as they like, the
   * upstream sees at most one read per refreshMs regardless of viewer count.
   */
  refreshMs: number;
  read(signal: AbortSignal): Promise<T>;
}

/** What a feed route serves: the payload plus how trustworthy it currently is. */
export type FeedSnapshot<T = unknown> = {
  fetchedAt: string;
  /** True when the last upstream read failed and the previous payload is being served. */
  degraded: boolean;
  payload: T;
};
