export declare const HOME: string;
export declare const VERSION: string;
export declare class BazaarError extends Error { status: number; retryAfter: number | null; }

export interface How {
  /** Another address than https://provenbazaar.com, such as its sandbox. */
  home?: string;
  /** Milliseconds; 15000 without it. */
  timeout?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}
export interface Found {
  id: string; name: string; description: string; endpoint: string; kind: 'mcp' | 'paid_api' | 'http' | string;
  fit?: 'full' | 'partial'; lacks?: string[]; call: Record<string, unknown>; needs_account?: boolean; price_usd: number | null;
  answered_30d?: string; last_answered?: string; response_ms?: number; page?: string; [more: string]: unknown;
}
export interface FindAnswer { results: Found[]; unmet: boolean; more_matched?: number; note?: string; [more: string]: unknown; }
export interface FindOptions extends How {
  maxPriceUsd?: number; kind?: 'mcp' | 'paid_api'; noAccount?: boolean; now?: boolean; limit?: 1 | 2 | 3 | 4 | 5; network?: string; lang?: string; full?: boolean;
}
export declare function find(need: string, options?: FindOptions): Promise<FindAnswer>;

export interface Verdict { answer: 'go' | 'careful' | 'hold' | 'no_record'; because: string; reasons: string[]; [more: string]: unknown; }
export interface CheckAnswer { url: string; verdict: Verdict; service?: Record<string, unknown>; if_it_fails?: Found[]; ticket?: string; [more: string]: unknown; }
export interface CheckOptions extends How { payTo?: string; network?: string; asset?: string; amount?: string | number; now?: boolean; full?: boolean; }
export declare function check(address: string, options?: CheckOptions): Promise<CheckAnswer>;

export interface Finding { id: string; what: string; why: string; }
export interface TestAnswer {
  url: string; ok: boolean; answer: 'works' | 'needs_sign_in' | 'needs_payment' | 'does_not_work' | 'not_tested'; says: string;
  to_mend: Finding[]; could_be_better: Finding[]; fine: Finding[];
  server?: { name?: string; version?: string; protocol: string; also_speaks?: string }; tools?: { count: number; more?: boolean; tokens_about: number; names: string[] };
  [more: string]: unknown;
}
/** Tests an MCP server at this moment. It waits up to a minute. */
export declare function testServer(address: string, options?: How): Promise<TestAnswer>;

export declare function changes(ids: string | string[], options?: How & { since?: string | Date }): Promise<{ changes: Array<Record<string, unknown>>; [more: string]: unknown }>;
export interface ManyResult { url: string | null; match: 'endpoint' | 'none'; verdict?: Verdict; listings: Array<Record<string, unknown>>; on_the_same_host?: Array<{ id: string; name: string; endpoint: string; page: string }>; [more: string]: unknown; }
export declare function checkMany(addresses: string | string[], options?: How & { sameHost?: boolean }): Promise<{ count: number; results: ManyResult[]; [more: string]: unknown }>;
/** For addresses that you do not want to tell: only the name of each host is sent, and twelve bits worked out from the rest of the address. */
export declare function checkOwn(addresses: string | string[], options?: How & { sameHost?: boolean }): Promise<{
  results: Array<{ address: string; listing: Record<string, unknown> | null; on_the_same_host?: Array<{ id: string; name: string; endpoint: string; page: string }> }>;
  sent: Array<{ host: string; marks: string[] }>; not_sent: Array<{ address: string; why: 'private' | 'key' | 'none' }>;
}>;
export declare function seen(payTo: string, options?: How & { url?: string }): Promise<Record<string, unknown>>;

export interface Seen {
  result: 'matches' | 'differs' | 'problem' | 'unknown'; reasons: string[]; verdict: Verdict | null; record: Record<string, unknown> | null; page: string | null; ticket: string | null; looked_at?: string | null;
}
export declare function checkBeforePaying(
  address: string,
  option?: { payTo?: string; network?: string; asset?: string; amount?: string; maxAmountRequired?: string; passport?: string } | null,
  options?: { now?: boolean; timeout?: number },
): Promise<Seen>;
export declare function reportOutcome(ticket: string, outcome: 'delivered' | 'failed' | 'wrong' | 'not_used', options?: { timeout?: number }): Promise<boolean>;
export declare const REASONS: Record<string, string>;
