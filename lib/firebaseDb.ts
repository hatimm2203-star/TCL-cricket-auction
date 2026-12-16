import {
  get as rtdbGet,
  onChildAdded,
  onValue,
  push as rtdbPush,
  ref as rtdbRef,
  remove as rtdbRemove,
  set as rtdbSet,
  type Unsubscribe,
} from "firebase/database";
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import {
  getFirebaseDatabase,
  getFirebaseStorage,
  isFirebaseClientConfigured,
} from "@/lib/firebaseClient";
import {
  PRIVATE_READ_TABLES,
  applyFiltersAndOrder,
  encodeRtdbKey,
  normalizeSnapshotRows,
  projectColumns,
} from "@/lib/firebaseRtdbHelper";
import type { DbOperationPayload } from "@/lib/firebaseDbEngine";

type DbResult<T = unknown> = { data: T | null; error: { message: string } | null };

const PUBLIC_CLIENT_READ_TABLES = new Set([
  "matches",
  "match_innings",
  "ball_events",
  "players",
  "bids",
  "auction_state",
  "auction_settings",
  "broadcast_settings",
  "tcl_rule_config",
  "camera_slots",
  "camera_broadcast_config",
  "player_categories",
]);

const uploadedPublicUrls = new Map<string, string>();

async function compressImageToDataUrl(file: File): Promise<string> {
  if (typeof window === "undefined") {
    throw new Error("Image compression requires browser context");
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.readAsDataURL(file);
  });

  if (dataUrl.length <= 180_000) return dataUrl;

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", 0.78));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

type DbRecord = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRowList = any[];

async function runClientOrServerDbOp<T = unknown>(
  payload: DbOperationPayload
): Promise<DbResult<T>> {
  if (typeof window === "undefined") {
    const { executeServerDbOp } = await import("@/lib/firebaseDbEngine");
    return (await executeServerDbOp(payload, false)) as DbResult<T>;
  }

  // Fast direct Firebase RTDB read for public collections when client SDK is configured
  if (
    payload.op === "select" &&
    !PRIVATE_READ_TABLES.has(payload.table) &&
    PUBLIC_CLIENT_READ_TABLES.has(payload.table) &&
    isFirebaseClientConfigured()
  ) {
    const db = getFirebaseDatabase();
    if (db) {
      try {
        const snap = await rtdbGet(rtdbRef(db, payload.table));
        const rows = snap.exists()
          ? normalizeSnapshotRows<Record<string, unknown>>(snap.val())
          : [];
        const filtered = applyFiltersAndOrder(
          rows,
          payload.filters ?? [],
          payload.orders ?? [],
          payload.limit ?? null
        );
        let joinedTeams: Map<string, Record<string, unknown>> | undefined;
        if (payload.select?.includes("team:teams(")) {
          const teamSnap = await rtdbGet(rtdbRef(db, "teams"));
          const teamRows = teamSnap.exists()
            ? normalizeSnapshotRows<Record<string, unknown>>(teamSnap.val())
            : [];
          joinedTeams = new Map(teamRows.map((t) => [String(t.id), t]));
        }
        const projected = projectColumns(filtered, payload.select, joinedTeams);
        if (payload.singleMode === "single") {
          if (projected.length === 0) {
            return { data: null, error: { message: `Row not found in ${payload.table}` } };
          }
          return { data: projected[0] as unknown as T, error: null };
        }
        if (payload.singleMode === "maybeSingle") {
          return { data: (projected[0] ?? null) as unknown as T, error: null };
        }
        return { data: projected as unknown as T, error: null };
      } catch {
        // Fall through to /api/db if RTDB client rules restrict direct read
      }
    }
  }

  const res = await fetch("/api/db", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as DbResult<T>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
class FirebaseQueryBuilder<T = DbRowList> implements PromiseLike<DbResult<T>> {
  private payload: DbOperationPayload;

  constructor(table: string) {
    this.payload = {
      table,
      op: "select",
      select: "*",
      filters: [],
      orders: [],
      limit: null,
      singleMode: null,
    };
  }

  select(columns = "*"): this {
    this.payload.select = columns;
    return this;
  }

  insert(values: unknown): this {
    this.payload.op = "insert";
    this.payload.values = values;
    this.payload.select = null;
    return this;
  }

  update(values: unknown): this {
    this.payload.op = "update";
    this.payload.values = values;
    this.payload.select = null;
    return this;
  }

  upsert(values: unknown, options?: { onConflict?: string }): this {
    this.payload.op = "upsert";
    this.payload.values = values;
    this.payload.onConflict = options?.onConflict ?? null;
    this.payload.select = null;
    return this;
  }

  delete(): this {
    this.payload.op = "delete";
    this.payload.select = null;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.payload.filters = [...(this.payload.filters ?? []), { op: "eq", column, value }];
    return this;
  }

  neq(column: string, value: unknown): this {
    this.payload.filters = [...(this.payload.filters ?? []), { op: "neq", column, value }];
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.payload.filters = [
      ...(this.payload.filters ?? []),
      { op: "in", column, value: values },
    ];
    return this;
  }

  like(column: string, pattern: string): this {
    this.payload.filters = [
      ...(this.payload.filters ?? []),
      { op: "like", column, value: pattern },
    ];
    return this;
  }

  order(
    column: string,
    options?: { ascending?: boolean; nullsFirst?: boolean }
  ): this {
    this.payload.orders = [
      ...(this.payload.orders ?? []),
      {
        column,
        ascending: options?.ascending ?? true,
        nullsFirst: options?.nullsFirst,
      },
    ];
    return this;
  }

  limit(count: number): this {
    this.payload.limit = count;
    return this;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  single(): FirebaseQueryBuilder<any> {
    this.payload.singleMode = "single";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this as unknown as FirebaseQueryBuilder<any>;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  maybeSingle(): FirebaseQueryBuilder<any> {
    this.payload.singleMode = "maybeSingle";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this as unknown as FirebaseQueryBuilder<any>;
  }

  then<TResult1 = DbResult<T>, TResult2 = never>(
    onfulfilled?: ((value: DbResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return runClientOrServerDbOp<T>(this.payload).then(onfulfilled, onrejected);
  }
}

export interface RealtimeChangePayload {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  new: DbRecord;
  old: DbRecord;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BroadcastPayload = Record<string, any>;

// Lightweight RTDB-backed channel abstraction replacing Supabase Realtime channels
export class FirebaseRealtimeChannel {
  readonly topic: string;
  private tableListeners: Array<{ table: string; cb: (payload: RealtimeChangePayload) => void }> = [];
  private broadcastListeners: Array<{
    event: string;
    cb: (msg: { payload: BroadcastPayload }) => void;
  }> = [];
  private unsubscribers: Unsubscribe[] = [];
  private senderId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  private allowSelf = false;
  private cleanTopic: string;

  constructor(name: string, opts?: { config?: { broadcast?: { self?: boolean } } }) {
    this.topic = `realtime:${name}`;
    this.cleanTopic = encodeRtdbKey(name);
    this.allowSelf = Boolean(opts?.config?.broadcast?.self);
  }

  on(
    type: "postgres_changes" | "broadcast" | string,
    filter: { table?: string; event?: string; schema?: string },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    callback: (payload: any) => void
  ): this {
    if (type === "postgres_changes" && filter?.table) {
      this.tableListeners.push({ table: filter.table, cb: callback });
    } else if (type === "broadcast") {
      this.broadcastListeners.push({ event: filter?.event ?? "*", cb: callback });
    }
    return this;
  }

  subscribe(statusCb?: (status: string) => void): this {
    activeChannels.add(this);
    const db = getFirebaseDatabase();
    if (!db) {
      statusCb?.("CLOSED");
      return this;
    }

    for (const listener of this.tableListeners) {
      let seenInitial = false;
      let prevMap = new Map<string, Record<string, unknown>>();
      let fallbackTimer: ReturnType<typeof setInterval> | null = null;

      const emitDiff = (nextMap: Map<string, Record<string, unknown>>) => {
        if (!seenInitial) {
          seenInitial = true;
          prevMap = nextMap;
          return;
        }
        nextMap.forEach((row, key) => {
          const prev = prevMap.get(key);
          if (!prev) {
            listener.cb({ eventType: "INSERT", new: row, old: {} });
          } else if (JSON.stringify(prev) !== JSON.stringify(row)) {
            listener.cb({ eventType: "UPDATE", new: row, old: prev });
          }
        });
        prevMap.forEach((oldRow, key) => {
          if (!nextMap.has(key)) {
            listener.cb({ eventType: "DELETE", old: oldRow, new: {} });
          }
        });
        prevMap = nextMap;
      };

      const startRestrictedTablePoll = () => {
        if (fallbackTimer) return;
        const pollOnce = async () => {
          if (typeof document !== "undefined" && document.hidden) return;
          try {
            const res = await runClientOrServerDbOp<Record<string, unknown>[]>({
              table: listener.table,
              op: "select",
              select: "*",
            });
            if (res.error || !Array.isArray(res.data)) return;
            const nextMap = new Map<string, Record<string, unknown>>();
            res.data.forEach((row, idx) => {
              if (row && typeof row === "object") {
                const k = String(row.key ?? row.id ?? row.slot_number ?? idx);
                nextMap.set(k, row);
              }
            });
            emitDiff(nextMap);
          } catch {
            // ignore transient fallback errors
          }
        };
        const pollMs = listener.table === "app_config" ? 3000 : 12000;
        void pollOnce();
        fallbackTimer = setInterval(() => void pollOnce(), pollMs);
      };

      const unsub = onValue(
        rtdbRef(db, listener.table),
        (snap) => {
          const val = snap.val();
          const nextMap = new Map<string, Record<string, unknown>>();
          if (val && typeof val === "object") {
            for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
              if (v && typeof v === "object") {
                nextMap.set(k, v as Record<string, unknown>);
              }
            }
          }
          emitDiff(nextMap);
        },
        () => {
          // RTDB rules restrict direct client reads on sensitive tables (e.g. app_config, teams);
          // gracefully fall back to authenticated/filtered /api/db diff polling.
          startRestrictedTablePoll();
        }
      );

      this.unsubscribers.push(() => {
        unsub();
        if (fallbackTimer) {
          clearInterval(fallbackTimer);
          fallbackTimer = null;
        }
      });
    }

    if (this.broadcastListeners.length > 0) {
      const mountedAt = Date.now() - 250;
      const sigRef = rtdbRef(db, `_signals/${this.cleanTopic}`);
      const unsub = onChildAdded(sigRef, (snap) => {
        const msg = snap.val() as {
          event?: string;
          payload?: unknown;
          senderId?: string;
          ts?: number;
        } | null;
        if (!msg) return;
        if (typeof msg.ts === "number" && msg.ts < mountedAt) return;
        if (!this.allowSelf && msg.senderId === this.senderId) return;
        for (const l of this.broadcastListeners) {
          if (l.event === "*" || l.event === msg.event) {
            l.cb({ payload: (msg.payload as BroadcastPayload) ?? {} });
          }
        }
        // Best-effort cleanup of consumed ephemeral signal
        if (typeof msg.ts === "number" && Date.now() - msg.ts > 15_000) {
          rtdbRemove(snap.ref).catch(() => {});
        }
      });
      this.unsubscribers.push(unsub);
    }

    setTimeout(() => statusCb?.("SUBSCRIBED"), 0);
    return this;
  }

  async send(message: {
    type?: string;
    event: string;
    payload?: unknown;
  }): Promise<"ok" | "error"> {
    const db = getFirebaseDatabase();
    if (!db) return "error";
    try {
      const sigRef = rtdbRef(db, `_signals/${this.cleanTopic}`);
      const pushed = rtdbPush(sigRef);
      await rtdbSet(pushed, {
        event: message.event,
        payload: message.payload ?? null,
        senderId: this.senderId,
        ts: Date.now(),
      });
      setTimeout(() => {
        rtdbRemove(pushed).catch(() => {});
      }, 20_000);
      return "ok";
    } catch {
      return "error";
    }
  }

  unsubscribe(): void {
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    this.unsubscribers = [];
  }
}

const activeChannels = new Set<FirebaseRealtimeChannel>();

export const firebaseDb = {
  from(table: string) {
    return new FirebaseQueryBuilder(table);
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async rpc<T = any>(
    fn: string,
    args: Record<string, unknown> = {}
  ): Promise<DbResult<T>> {
    if (typeof window === "undefined") {
      const { executeFirebaseRpc } = await import("@/lib/firebaseRpcEngine");
      return (await executeFirebaseRpc(fn, args)) as DbResult<T>;
    }
    const res = await fetch("/api/rpc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fn, args }),
    });
    return (await res.json()) as DbResult<T>;
  },

  storage: {
    from(bucket: string) {
      return {
        async upload(
          filePath: string,
          file: File,
          _options?: Record<string, unknown>
        ): Promise<{ error: { message: string } | null }> {
          void _options;
          const key = `${bucket}/${filePath}`;
          const storage = getFirebaseStorage();
          if (storage) {
            try {
              const r = storageRef(storage, `${bucket}/${filePath}`);
              await uploadBytes(r, file, { contentType: file.type || "image/jpeg" });
              const url = await getDownloadURL(r);
              uploadedPublicUrls.set(key, url);
              return { error: null };
            } catch {
              // Fall back to compressed Data URL when Firebase Storage is unavailable on Spark tier
            }
          }
          try {
            const dataUrl = await compressImageToDataUrl(file);
            uploadedPublicUrls.set(key, dataUrl);
            return { error: null };
          } catch (err) {
            return {
              error: { message: err instanceof Error ? err.message : "Upload failed" },
            };
          }
        },
        getPublicUrl(filePath: string): { data: { publicUrl: string } } {
          const key = `${bucket}/${filePath}`;
          const url = uploadedPublicUrls.get(key) ?? `/media/${encodeURIComponent(bucket)}/${filePath}`;
          return { data: { publicUrl: url } };
        },
      };
    },
  },

  channel(name: string, opts?: { config?: { broadcast?: { self?: boolean } } }) {
    return new FirebaseRealtimeChannel(name, opts);
  },

  removeChannel(ch: FirebaseRealtimeChannel | null | undefined) {
    if (!ch) return;
    ch.unsubscribe();
    activeChannels.delete(ch);
  },

  getChannels(): FirebaseRealtimeChannel[] {
    return Array.from(activeChannels);
  },
};
