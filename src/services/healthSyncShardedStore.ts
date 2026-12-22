import AsyncStorage from '@react-native-async-storage/async-storage';
import type { HealthObservationDraft } from '../types';
import { aggregateCanonicalHealthObservations, canonicalHealthDay, type CanonicalDailyAggregate } from '@fiteatsy/health-intelligence';

/**
 * V3 keeps the durable, unbounded health history out of the startup document.
 * The V2 key is deliberately retained as an immutable recovery archive.  V3 is
 * only made authoritative after every source entry has been copied and checked.
 */
const VERSION = 3;
const QUEUE_SHARDS = 256;
const HISTORY_SHARDS = 64;
const MIGRATION_BATCH_SIZE = 1_000;
/**
 * RNCAsyncStorage serializes its native manifest for every write operation.
 * The incident device already has a 676 KiB native manifest, so a 1 MiB cap
 * is the smallest evidence-based bound that can checkpoint its current state
 * while retaining the 1,000-record parsing window covered by regression.
 */
export const HEALTH_STORAGE_NATIVE_WRITE_MAX_ENTRIES = 48;
export const HEALTH_STORAGE_NATIVE_WRITE_MAX_BYTES = 1024 * 1024;
const queueManifestKey = (scope: string) => `@fiteatsy/health-queue-v${VERSION}:manifest:${scope}`;
const queueKey = (scope: string, shard: number) => `@fiteatsy/health-queue-v${VERSION}:${scope}:${shard}`;
const historyManifestKey = (scope: string) => `@fiteatsy/health-history-v${VERSION}:manifest:${scope}`;
const historyKey = (scope: string, bucket: string) => `@fiteatsy/health-history-v${VERSION}:${scope}:${bucket}`;
const presentationManifestKey = (scope: string) => `@fiteatsy/health-presentation-v${VERSION}:manifest:${scope}`;
const presentationKey = (scope: string, bucket: string) => `@fiteatsy/health-presentation-v${VERSION}:${scope}:${bucket}`;
const controlKey = (scope: string) => `@fiteatsy/health-sync-local-v${VERSION}:${scope}`;
const activationKey = (scope: string) => `@fiteatsy/health-sync-v${VERSION}:active:${scope}`;
const migrationKey = (scope: string) => `@fiteatsy/health-sync-v${VERSION}:migration:${scope}`;
const legacyKey = (scope: string, version: 1 | 2) => `@fiteatsy/health-sync-local-v${version}:${scope}`;

const hash = (value: string) => {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(16).padStart(8, '0');
};

export const healthObservationIdentity = (item: HealthObservationDraft) => item.syncKey
  ?? `${item.sourceProvider}:${item.metricType}:${item.sourceRecordId ?? item.measuredAtISO}`;

const queueShardFor = (key: string) => Number.parseInt(hash(key).slice(0, 8), 16) % QUEUE_SHARDS;
const healthBucketFor = (item: HealthObservationDraft, fallbackOffsetMinutes: number) => encodeURIComponent(
  `${canonicalHealthDay(item, fallbackOffsetMinutes)}|${item.metricType}|${Number.parseInt(hash(healthObservationIdentity(item)), 16) % HISTORY_SHARDS}`
);

export type StoredHealthRecord = {
  observation: HealthObservationDraft;
  uploaded: boolean;
  updatedAtISO: string;
};

export type HealthStorageLifecycle = {
  lastHealthReadAtISO: string | null;
  lastSavedAtISO: string | null;
  lastUploadedAtISO: string | null;
  lastFullySyncedAtISO: string | null;
};

export type ShardedControlState = {
  records: Record<string, StoredHealthRecord>;
  presentationRecords: Record<string, HealthObservationDraft>;
  cursors: Record<string, string>;
  providerConnected: boolean;
  canonicalScoreSnapshot: unknown | null;
  aggregates: CanonicalDailyAggregate[];
  aggregatesDirty: boolean;
  calculatedResults?: Record<string, unknown>;
  lifecycle: HealthStorageLifecycle;
};

type QueueManifest = { shards: number[]; counts: Record<string, number>; pendingCount: number };
type BucketManifest = { buckets: string[]; recordCount: number };
type MigrationState = 'NOT_STARTED' | 'PREFLIGHT_VERIFIED' | 'ARCHIVE_VERIFIED' | 'MIGRATION_IN_PROGRESS'
  | 'SHARDS_WRITTEN' | 'INTEGRITY_VERIFIED' | 'COMMITTED' | 'RECOVERY_REQUIRED';
export type HealthStorageMigrationManifest = {
  version: number;
  state: MigrationState;
  sourceVersion: 1 | 2 | null;
  archive: { key: string; bytes: number; checksum: string } | null;
  records: { source: number; valid: number; pending: number; history: number; invalid: number };
  presentations: { source: number; valid: number; destination: number; invalid: number };
  startedAtISO: string | null;
  completedAtISO: string | null;
  failure: string | null;
};

const emptyQueueManifest = (): QueueManifest => ({ shards: [], counts: {}, pendingCount: 0 });
const emptyBucketManifest = (): BucketManifest => ({ buckets: [], recordCount: 0 });
const parse = <T>(value: string | null, fallback: T): T => {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
};
const queueManifest = async (scope: string) => parse(await AsyncStorage.getItem(queueManifestKey(scope)), emptyQueueManifest());
const historyManifest = async (scope: string) => parse(await AsyncStorage.getItem(historyManifestKey(scope)), emptyBucketManifest());
const presentationManifest = async (scope: string) => parse(await AsyncStorage.getItem(presentationManifestKey(scope)), emptyBucketManifest());
const queueRows = async (scope: string, shard: number) => parse<Record<string, StoredHealthRecord>>(await AsyncStorage.getItem(queueKey(scope, shard)), {});
const historyRows = async (scope: string, bucket: string) => parse<Record<string, HealthObservationDraft>>(await AsyncStorage.getItem(historyKey(scope, bucket)), {});
const presentationRows = async (scope: string, bucket: string) => parse<Record<string, HealthObservationDraft>>(await AsyncStorage.getItem(presentationKey(scope, bucket)), {});

type StorageMutation = [string, string];

const storageMutationBytes = ([key, value]: StorageMutation) => key.length + value.length;

/**
 * RNCAsyncStorage does not provide a cross-key transaction.  This only bounds
 * one native write call; migration activation remains a separate, verified
 * final step and the retained V1/V2 archive remains the recovery source.
 */
export const partitionHealthStorageMutations = (mutations: StorageMutation[]) => {
  const batches: StorageMutation[][] = [];
  let batch: StorageMutation[] = [];
  let batchBytes = 0;
  for (const mutation of mutations) {
    const bytes = storageMutationBytes(mutation);
    if (bytes > HEALTH_STORAGE_NATIVE_WRITE_MAX_BYTES) {
      throw new Error('health_storage_native_write_value_too_large');
    }
    if (batch.length && (batch.length >= HEALTH_STORAGE_NATIVE_WRITE_MAX_ENTRIES
      || batchBytes + bytes > HEALTH_STORAGE_NATIVE_WRITE_MAX_BYTES)) {
      batches.push(batch);
      batch = [];
      batchBytes = 0;
    }
    batch.push(mutation);
    batchBytes += bytes;
  }
  if (batch.length) batches.push(batch);
  return batches;
};

const writeHealthStorageMutations = async (mutations: StorageMutation[]) => {
  for (const batch of partitionHealthStorageMutations(mutations)) {
    await AsyncStorage.multiSet(batch);
  }
};

const writeMigrationManifest = (scope: string, manifest: HealthStorageMigrationManifest) =>
  writeHealthStorageMutations([[migrationKey(scope), JSON.stringify(manifest)]]);

const scopeOperations = new Map<string, Promise<unknown>>();
export const serializeHealthStorageScope = <T>(scope: string, operation: () => Promise<T>): Promise<T> => {
  const previous = scopeOperations.get(scope) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  scopeOperations.set(scope, current);
  return current.finally(() => {
    if (scopeOperations.get(scope) === current) scopeOperations.delete(scope);
  });
};

export const isHealthStorageV3Active = async (scope: string) => {
  const activation = parse<{ version?: number; state?: string }>(await AsyncStorage.getItem(activationKey(scope)), {});
  return activation.version === VERSION && activation.state === 'COMMITTED';
};

export const readShardedControlState = async (scope: string) => {
  if (!await isHealthStorageV3Active(scope)) return null;
  return parse<ShardedControlState | null>(await AsyncStorage.getItem(controlKey(scope)), null);
};

export const writeShardedControlState = (scope: string, state: ShardedControlState) =>
  writeHealthStorageMutations([[controlKey(scope), JSON.stringify(state)]]);

const persistHistoryRows = async (
  scope: string,
  rows: HealthObservationDraft[],
  fallbackOffsetMinutes: number,
  manifest: BucketManifest
) => {
  const grouped = new Map<string, HealthObservationDraft[]>();
  const mutations: StorageMutation[] = [];
  for (const row of rows) {
    const bucket = healthBucketFor(row, fallbackOffsetMinutes);
    grouped.set(bucket, [...(grouped.get(bucket) ?? []), row]);
  }
  let changed = 0;
  for (const [bucket, items] of grouped) {
    const stored = await historyRows(scope, bucket);
    for (const item of items) {
      const identity = healthObservationIdentity(item);
      if (JSON.stringify(stored[identity]) !== JSON.stringify(item)) changed += 1;
      stored[identity] = item;
    }
    mutations.push([historyKey(scope, bucket), JSON.stringify(stored)]);
    if (!manifest.buckets.includes(bucket)) manifest.buckets.push(bucket);
  }
  manifest.recordCount += changed;
  return { changed, mutations };
};

const persistPresentationRows = async (
  scope: string,
  rows: HealthObservationDraft[],
  fallbackOffsetMinutes: number,
  manifest: BucketManifest
) => {
  const grouped = new Map<string, HealthObservationDraft[]>();
  const mutations: StorageMutation[] = [];
  for (const row of rows) {
    const bucket = healthBucketFor(row, fallbackOffsetMinutes);
    grouped.set(bucket, [...(grouped.get(bucket) ?? []), row]);
  }
  let changed = 0;
  for (const [bucket, items] of grouped) {
    const stored = await presentationRows(scope, bucket);
    for (const item of items) {
      const identity = healthObservationIdentity(item);
      if (JSON.stringify(stored[identity]) !== JSON.stringify(item)) changed += 1;
      stored[identity] = item;
    }
    mutations.push([presentationKey(scope, bucket), JSON.stringify(stored)]);
    if (!manifest.buckets.includes(bucket)) manifest.buckets.push(bucket);
  }
  manifest.recordCount += changed;
  return { changed, mutations };
};

const enqueueRows = async (scope: string, rows: StoredHealthRecord[], manifest: QueueManifest) => {
  const grouped = new Map<number, StoredHealthRecord[]>();
  const mutations: StorageMutation[] = [];
  for (const row of rows) {
    const key = healthObservationIdentity(row.observation);
    const shard = queueShardFor(key);
    grouped.set(shard, [...(grouped.get(shard) ?? []), row]);
  }
  for (const [shard, items] of grouped) {
    const stored = await queueRows(scope, shard);
    const before = Object.keys(stored).length;
    for (const item of items) stored[healthObservationIdentity(item.observation)] = item;
    const after = Object.keys(stored).length;
    mutations.push([queueKey(scope, shard), JSON.stringify(stored)]);
    if (!manifest.shards.includes(shard)) manifest.shards.push(shard);
    manifest.counts[String(shard)] = after;
    manifest.pendingCount += after - before;
  }
  return mutations;
};

/** Writes history first. An unchanged acknowledged observation is never requeued. */
const persistShardedRecordsUnlocked = async (
  scope: string,
  records: StoredHealthRecord[],
  fallbackOffsetMinutes: number,
  forcePendingQueue = false
) => {
    const [queue, history] = await Promise.all([queueManifest(scope), historyManifest(scope)]);
    const queueCandidates: StoredHealthRecord[] = [];
    const historyByBucket = new Map<string, Record<string, HealthObservationDraft>>();
    for (const record of records) {
      const bucket = healthBucketFor(record.observation, fallbackOffsetMinutes);
      let stored = historyByBucket.get(bucket);
      if (!stored) {
        stored = await historyRows(scope, bucket);
        historyByBucket.set(bucket, stored);
      }
      const previous = stored[healthObservationIdentity(record.observation)];
      if (!record.uploaded && (forcePendingQueue || JSON.stringify(previous) !== JSON.stringify(record.observation))) {
        queueCandidates.push(record);
      }
    }
    const historyWrites = await persistHistoryRows(scope, records.map((record) => record.observation), fallbackOffsetMinutes, history);
    const queueWrites = await enqueueRows(scope, queueCandidates, queue);
    await writeHealthStorageMutations([
      ...historyWrites.mutations,
      ...queueWrites,
      [historyManifestKey(scope), JSON.stringify(history)],
      [queueManifestKey(scope), JSON.stringify(queue)]
    ]);
  return { pendingCount: queue.pendingCount };
};

export const persistShardedRecords = (scope: string, records: StoredHealthRecord[], fallbackOffsetMinutes: number) =>
  serializeHealthStorageScope(scope, () => persistShardedRecordsUnlocked(scope, records, fallbackOffsetMinutes));

const persistShardedPresentationUnlocked = async (scope: string, rows: HealthObservationDraft[], fallbackOffsetMinutes: number) => {
  const manifest = await presentationManifest(scope);
  const writes = await persistPresentationRows(scope, rows, fallbackOffsetMinutes, manifest);
  await writeHealthStorageMutations([
    ...writes.mutations,
    [presentationManifestKey(scope), JSON.stringify(manifest)]
  ]);
};

export const persistShardedPresentation = (scope: string, rows: HealthObservationDraft[], fallbackOffsetMinutes: number) =>
  serializeHealthStorageScope(scope, () => persistShardedPresentationUnlocked(scope, rows, fallbackOffsetMinutes));

export const countShardedPending = async (scope: string) => (await queueManifest(scope)).pendingCount;

export const readShardedPending = async (scope: string, limit: number) => {
  const manifest = await queueManifest(scope);
  const output: { recordKey: string; observation: HealthObservationDraft }[] = [];
  for (const shard of manifest.shards) {
    const rows = await queueRows(scope, shard);
    for (const [recordKey, row] of Object.entries(rows).sort(([, left], [, right]) => left.updatedAtISO.localeCompare(right.updatedAtISO))) {
      output.push({ recordKey, observation: row.observation });
      if (output.length >= limit) return output;
    }
  }
  return output;
};

export const readShardedQueueDiagnostics = async (scope: string, nowMs = Date.now()) => {
  const manifest = await queueManifest(scope);
  let oldestPendingAgeMs: number | null = null;
  for (const shard of manifest.shards) {
    for (const record of Object.values(await queueRows(scope, shard))) {
      const timestamp = Date.parse(record.updatedAtISO);
      if (!Number.isFinite(timestamp)) continue;
      const age = Math.max(0, nowMs - timestamp);
      if (oldestPendingAgeMs == null || age > oldestPendingAgeMs) oldestPendingAgeMs = age;
    }
  }
  return { pendingCount: manifest.pendingCount, oldestPendingAgeMs };
};

export const acknowledgeShardedPending = (scope: string, recordKeys: string[]) =>
  serializeHealthStorageScope(scope, async () => {
    const manifest = await queueManifest(scope);
    const grouped = new Map<number, string[]>();
    const mutations: StorageMutation[] = [];
    const removals: string[] = [];
    for (const key of recordKeys) {
      const shard = queueShardFor(key);
      grouped.set(shard, [...(grouped.get(shard) ?? []), key]);
    }
    for (const [shard, keys] of grouped) {
      const stored = await queueRows(scope, shard);
      let removed = 0;
      for (const key of keys) if (stored[key]) { delete stored[key]; removed += 1; }
      const count = Object.keys(stored).length;
      if (count) mutations.push([queueKey(scope, shard), JSON.stringify(stored)]);
      else removals.push(queueKey(scope, shard));
      manifest.pendingCount = Math.max(0, manifest.pendingCount - removed);
      manifest.counts[String(shard)] = count;
      if (!count) manifest.shards = manifest.shards.filter((value) => value !== shard);
    }
    await writeHealthStorageMutations([...mutations, [queueManifestKey(scope), JSON.stringify(manifest)]]);
    if (removals.length) await AsyncStorage.multiRemove(removals);
    return manifest.pendingCount;
  });

export const discardShardedPending = (scope: string, predicate: (record: StoredHealthRecord) => boolean) =>
  serializeHealthStorageScope(scope, async () => {
    const manifest = await queueManifest(scope);
    let removed = 0;
    const mutations: StorageMutation[] = [];
    const removals: string[] = [];
    for (const shard of [...manifest.shards]) {
      const stored = await queueRows(scope, shard);
      for (const [key, record] of Object.entries(stored)) {
        if (predicate(record)) { delete stored[key]; removed += 1; }
      }
      const count = Object.keys(stored).length;
      if (count) mutations.push([queueKey(scope, shard), JSON.stringify(stored)]);
      else removals.push(queueKey(scope, shard));
      manifest.counts[String(shard)] = count;
      if (!count) manifest.shards = manifest.shards.filter((value) => value !== shard);
    }
    manifest.pendingCount = Math.max(0, manifest.pendingCount - removed);
    await writeHealthStorageMutations([...mutations, [queueManifestKey(scope), JSON.stringify(manifest)]]);
    if (removals.length) await AsyncStorage.multiRemove(removals);
    return removed;
  });

const rowsFromManifest = async (scope: string, manifest: BucketManifest, reader: (scope: string, bucket: string) => Promise<Record<string, HealthObservationDraft>>) => {
  const output: HealthObservationDraft[] = [];
  for (const bucket of manifest.buckets) output.push(...Object.values(await reader(scope, bucket)));
  return output;
};

export const readShardedPresentation = async (scope: string) => rowsFromManifest(scope, await presentationManifest(scope), presentationRows);

export const recomputeShardedAggregates = async (
  scope: string,
  fallbackOffsetMinutes: number,
  nowMs: number
) => {
  const [history, presentation] = await Promise.all([historyManifest(scope), presentationManifest(scope)]);
  // Physical shard keys intentionally include a record hash. Reconstruct the
  // logical health-day/metric group before invoking the unchanged canonical
  // aggregation engine, so storage sharding cannot alter calculation inputs.
  const logicalGroups = new Map<string, HealthObservationDraft[]>();
  const add = (item: HealthObservationDraft) => {
    const key = `${canonicalHealthDay(item, fallbackOffsetMinutes)}|${item.metricType}`;
    logicalGroups.set(key, [...(logicalGroups.get(key) ?? []), item]);
  };
  for (const bucket of history.buckets) {
    for (const item of Object.values(await historyRows(scope, bucket))) add(item);
  }
  for (const bucket of presentation.buckets) {
    for (const item of Object.values(await presentationRows(scope, bucket))) {
      // The measurement method already gives platform cumulative statistics
      // their canonical source priority. Preserve the provider identity so the
      // derived result remains valid for the calculated-results upload contract.
      add(item);
    }
  }
  const output: CanonicalDailyAggregate[] = [];
  for (const source of logicalGroups.values()) {
    output.push(...aggregateCanonicalHealthObservations(source, { fallbackOffsetMinutes, nowMs }));
  }
  return output;
};

const validObservation = (value: unknown): value is HealthObservationDraft => {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<HealthObservationDraft>;
  return typeof item.metricType === 'string'
    && typeof item.value === 'number'
    && Number.isFinite(item.value)
    && typeof item.unit === 'string'
    && typeof item.measuredAtISO === 'string'
    && Number.isFinite(Date.parse(item.measuredAtISO))
    && typeof item.sourceProvider === 'string';
};

const readStringEnd = (raw: string, start: number) => {
  let escaped = false;
  for (let cursor = start + 1; cursor < raw.length; cursor += 1) {
    const character = raw[cursor];
    if (character === '"' && !escaped) return cursor + 1;
    escaped = character === '\\' && !escaped;
    if (character !== '\\') escaped = false;
  }
  return -1;
};

const readValueEnd = (raw: string, start: number) => {
  if (raw[start] === '"') return readStringEnd(raw, start);
  if (raw[start] !== '{' && raw[start] !== '[') {
    let cursor = start;
    while (cursor < raw.length && !/[\s,}]/.test(raw[cursor])) cursor += 1;
    return cursor;
  }
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let cursor = start; cursor < raw.length; cursor += 1) {
    const character = raw[cursor];
    if (quoted) {
      if (character === '"' && !escaped) quoted = false;
      escaped = character === '\\' && !escaped;
      if (character !== '\\') escaped = false;
      continue;
    }
    if (character === '"') { quoted = true; continue; }
    if (character === '{' || character === '[') depth += 1;
    if (character === '}' || character === ']') {
      depth -= 1;
      if (depth === 0) return cursor + 1;
    }
  }
  return -1;
};

type JsonRange = { start: number; end: number };
const topLevelRanges = (raw: string): Map<string, JsonRange> | null => {
  const ranges = new Map<string, JsonRange>();
  let cursor = 0;
  while (/\s/.test(raw[cursor] ?? '')) cursor += 1;
  if (raw[cursor] !== '{') return null;
  cursor += 1;
  while (cursor < raw.length) {
    while (/[\s,]/.test(raw[cursor] ?? '')) cursor += 1;
    if (raw[cursor] === '}') return ranges;
    if (raw[cursor] !== '"') return null;
    const keyEnd = readStringEnd(raw, cursor);
    if (keyEnd < 0) return null;
    let key: string;
    try { key = JSON.parse(raw.slice(cursor, keyEnd)) as string; } catch { return null; }
    cursor = keyEnd;
    while (/\s/.test(raw[cursor] ?? '')) cursor += 1;
    if (raw[cursor] !== ':') return null;
    cursor += 1;
    while (/\s/.test(raw[cursor] ?? '')) cursor += 1;
    const start = cursor;
    const end = readValueEnd(raw, start);
    if (end < 0) return null;
    ranges.set(key, { start, end });
    cursor = end;
  }
  return null;
};

function* objectEntries(raw: string, range: JsonRange | undefined): Generator<[string, JsonRange]> {
  if (!range || raw[range.start] !== '{') return;
  let cursor = range.start + 1;
  while (cursor < range.end) {
    while (/[\s,]/.test(raw[cursor] ?? '')) cursor += 1;
    if (raw[cursor] === '}') return;
    if (raw[cursor] !== '"') return;
    const keyEnd = readStringEnd(raw, cursor);
    if (keyEnd < 0) return;
    let key: string;
    try { key = JSON.parse(raw.slice(cursor, keyEnd)) as string; } catch { return; }
    cursor = keyEnd;
    while (/\s/.test(raw[cursor] ?? '')) cursor += 1;
    if (raw[cursor] !== ':') return;
    cursor += 1;
    while (/\s/.test(raw[cursor] ?? '')) cursor += 1;
    const start = cursor;
    const end = readValueEnd(raw, start);
    if (end < 0) return;
    yield [key, { start, end }];
    cursor = end;
  }
}

const parseSmall = <T>(raw: string, range: JsonRange | undefined, fallback: T) => {
  if (!range || range.end - range.start > 512 * 1024) return fallback;
  return parse<T>(raw.slice(range.start, range.end), fallback);
};

const initialManifest = (): HealthStorageMigrationManifest => ({
  version: VERSION,
  state: 'NOT_STARTED',
  sourceVersion: null,
  archive: null,
  records: { source: 0, valid: 0, pending: 0, history: 0, invalid: 0 },
  presentations: { source: 0, valid: 0, destination: 0, invalid: 0 },
  startedAtISO: null,
  completedAtISO: null,
  failure: null
});

const createControlState = (raw: string, ranges: Map<string, JsonRange>, latestRecords: Record<string, StoredHealthRecord>, latestPresentations: Record<string, HealthObservationDraft>): ShardedControlState => ({
  records: latestRecords,
  presentationRecords: latestPresentations,
  cursors: parseSmall<Record<string, string>>(raw, ranges.get('cursors'), {}),
  providerConnected: parseSmall<boolean>(raw, ranges.get('providerConnected'), false) === true,
  canonicalScoreSnapshot: parseSmall<unknown | null>(raw, ranges.get('canonicalScoreSnapshot'), null),
  aggregates: parseSmall<CanonicalDailyAggregate[]>(raw, ranges.get('aggregates'), []),
  aggregatesDirty: parseSmall<boolean>(raw, ranges.get('aggregatesDirty'), false) === true,
  lifecycle: {
    lastHealthReadAtISO: null,
    lastSavedAtISO: null,
    lastUploadedAtISO: null,
    lastFullySyncedAtISO: null,
    ...parseSmall<Partial<HealthStorageLifecycle>>(raw, ranges.get('lifecycle'), {})
  }
});

const flushRecords = async (
  scope: string,
  batch: StoredHealthRecord[],
  fallbackOffsetMinutes: number,
  latest: Record<string, StoredHealthRecord>
) => {
  if (!batch.length) return;
  // Migration has not reached an upload phase yet. Replaying a checkpoint must
  // therefore restore every source-pending record into its queue shard even if
  // its history row was committed before a process interruption.
  await persistShardedRecordsUnlocked(scope, batch, fallbackOffsetMinutes, true);
  for (const record of batch) {
    const previous = latest[record.observation.metricType];
    if (!previous || record.observation.measuredAtISO >= previous.observation.measuredAtISO) latest[record.observation.metricType] = record;
  }
};

const flushPresentations = async (
  scope: string,
  batch: HealthObservationDraft[],
  fallbackOffsetMinutes: number,
  latest: Record<string, HealthObservationDraft>
) => {
  if (!batch.length) return;
  await persistShardedPresentationUnlocked(scope, batch, fallbackOffsetMinutes);
  for (const item of batch) {
    const previous = latest[item.metricType];
    if (!previous || item.measuredAtISO >= previous.measuredAtISO) latest[item.metricType] = item;
  }
};

/**
 * Converts a retained V1/V2 archive without ever calling JSON.parse on its
 * full document. The raw archive is read once because AsyncStorage has no
 * streaming API, but nested records are parsed and persisted in bounded batches.
 */
export const migrateLegacyHealthStorage = (scope: string, fallbackOffsetMinutes: number) =>
  serializeHealthStorageScope(scope, async () => {
    if (await isHealthStorageV3Active(scope)) return parse<HealthStorageMigrationManifest>(await AsyncStorage.getItem(migrationKey(scope)), initialManifest());
    const existing = parse<HealthStorageMigrationManifest>(await AsyncStorage.getItem(migrationKey(scope)), initialManifest());
    let sourceVersion: 1 | 2 | null = null;
    let raw: string | null = null;
    for (const version of [2, 1] as const) {
      const candidate = await AsyncStorage.getItem(legacyKey(scope, version));
      if (candidate != null) { sourceVersion = version; raw = candidate; break; }
    }
    if (raw == null) {
      const empty: ShardedControlState = {
        records: {}, presentationRecords: {}, cursors: {}, providerConnected: false, canonicalScoreSnapshot: null,
        aggregates: [], aggregatesDirty: false,
        lifecycle: { lastHealthReadAtISO: null, lastSavedAtISO: null, lastUploadedAtISO: null, lastFullySyncedAtISO: null }
      };
      const complete = { ...initialManifest(), state: 'COMMITTED' as const, completedAtISO: new Date().toISOString() };
      await writeHealthStorageMutations([
        [controlKey(scope), JSON.stringify(empty)],
        [migrationKey(scope), JSON.stringify(complete)]
      ]);
      await writeHealthStorageMutations([[activationKey(scope), JSON.stringify({ version: VERSION, state: 'COMMITTED' })]]);
      return complete;
    }
    if (sourceVersion == null) throw new Error('health_storage_legacy_source_unresolved');
    const ranges = topLevelRanges(raw);
    const archive = { key: legacyKey(scope, sourceVersion), bytes: raw.length, checksum: hash(raw) };
    let manifest: HealthStorageMigrationManifest = {
      ...existing,
      state: 'PREFLIGHT_VERIFIED',
      sourceVersion,
      archive,
      startedAtISO: existing.startedAtISO ?? new Date().toISOString(),
      failure: null
    };
    await writeMigrationManifest(scope, manifest);
    if (!ranges) {
      manifest = { ...manifest, state: 'RECOVERY_REQUIRED', failure: 'LEGACY_TOP_LEVEL_JSON_INVALID' };
      await writeMigrationManifest(scope, manifest);
      throw new Error('health_storage_legacy_archive_invalid');
    }
    manifest = { ...manifest, state: 'ARCHIVE_VERIFIED' };
    await writeMigrationManifest(scope, manifest);
    const latestRecords: Record<string, StoredHealthRecord> = {};
    const latestPresentations: Record<string, HealthObservationDraft> = {};
    let recordBatch: StoredHealthRecord[] = [];
    let presentationBatch: HealthObservationDraft[] = [];
    manifest = { ...manifest, state: 'MIGRATION_IN_PROGRESS', records: initialManifest().records, presentations: initialManifest().presentations };
    await writeMigrationManifest(scope, manifest);
    for (const [, range] of objectEntries(raw, ranges.get('records'))) {
      manifest.records.source += 1;
      const row = parse<StoredHealthRecord | null>(raw.slice(range.start, range.end), null);
      if (!row || !validObservation(row.observation) || typeof row.uploaded !== 'boolean' || typeof row.updatedAtISO !== 'string') {
        manifest.records.invalid += 1;
        continue;
      }
      manifest.records.valid += 1;
      if (!row.uploaded) manifest.records.pending += 1;
      recordBatch.push(row);
      if (recordBatch.length === MIGRATION_BATCH_SIZE) {
        await flushRecords(scope, recordBatch, fallbackOffsetMinutes, latestRecords);
        manifest.records.history += recordBatch.length;
        recordBatch = [];
        await writeMigrationManifest(scope, manifest);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
    if (recordBatch.length) {
      await flushRecords(scope, recordBatch, fallbackOffsetMinutes, latestRecords);
      manifest.records.history += recordBatch.length;
    }
    for (const [, range] of objectEntries(raw, ranges.get('presentationRecords'))) {
      manifest.presentations.source += 1;
      const item = parse<HealthObservationDraft | null>(raw.slice(range.start, range.end), null);
      if (!validObservation(item)) { manifest.presentations.invalid += 1; continue; }
      manifest.presentations.valid += 1;
      presentationBatch.push(item);
      if (presentationBatch.length === MIGRATION_BATCH_SIZE) {
        await flushPresentations(scope, presentationBatch, fallbackOffsetMinutes, latestPresentations);
        manifest.presentations.destination += presentationBatch.length;
        presentationBatch = [];
        await writeMigrationManifest(scope, manifest);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
    if (presentationBatch.length) {
      await flushPresentations(scope, presentationBatch, fallbackOffsetMinutes, latestPresentations);
      manifest.presentations.destination += presentationBatch.length;
    }
    const pending = await countShardedPending(scope);
    if (manifest.records.invalid || manifest.presentations.invalid
      || manifest.records.history !== manifest.records.valid || pending !== manifest.records.pending) {
      manifest = {
        ...manifest,
        state: 'RECOVERY_REQUIRED',
        failure: manifest.records.invalid || manifest.presentations.invalid
          ? 'LEGACY_RECORD_VALIDATION_FAILED'
          : 'DESTINATION_INTEGRITY_MISMATCH'
      };
      await writeMigrationManifest(scope, manifest);
      throw new Error('health_storage_migration_integrity_mismatch');
    }
    manifest = { ...manifest, state: 'INTEGRITY_VERIFIED' };
    await writeMigrationManifest(scope, manifest);
    const control = createControlState(raw, ranges, latestRecords, latestPresentations);
    await writeHealthStorageMutations([
      [controlKey(scope), JSON.stringify(control)],
      [migrationKey(scope), JSON.stringify({ ...manifest, state: 'COMMITTED', completedAtISO: new Date().toISOString() })]
    ]);
    await writeHealthStorageMutations([[activationKey(scope), JSON.stringify({ version: VERSION, state: 'COMMITTED' })]]);
    return parse<HealthStorageMigrationManifest>(await AsyncStorage.getItem(migrationKey(scope)), manifest);
  });
