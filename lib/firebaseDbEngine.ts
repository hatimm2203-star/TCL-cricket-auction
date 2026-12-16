import crypto from "crypto";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  KEYED_TABLES,
  PRIVATE_READ_TABLES,
  SINGLETON_TABLES,
  applyFiltersAndOrder,
  encodeRtdbKey,
  getRowRtdbKey,
  normalizeSnapshotRows,
  projectColumns,
  type QueryFilter,
  type QueryOrder,
} from "@/lib/firebaseRtdbHelper";

export interface DbOperationPayload {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  select?: string | null;
  filters?: QueryFilter[];
  orders?: QueryOrder[];
  limit?: number | null;
  singleMode?: "single" | "maybeSingle" | null;
  values?: unknown;
  onConflict?: string | null;
}

const SENSITIVE_APP_CONFIG_KEYS = new Set(["admin_passcode", "scorer_passcode"]);

export async function executeServerDbOp(
  payload: DbOperationPayload,
  fromClientApi = false
): Promise<{ data: unknown; error: { message: string } | null }> {
  const {
    table,
    op,
    select,
    filters = [],
    orders = [],
    limit = null,
    singleMode = null,
    values,
  } = payload;

  if (!table || typeof table !== "string") {
    return { data: null, error: { message: "Missing table name" } };
  }

  if (fromClientApi && PRIVATE_READ_TABLES.has(table)) {
    return { data: null, error: { message: `Direct access to ${table} is denied` } };
  }

  const db = getAdminDb();

  try {
    if (op === "select") {
      const snap = await db.ref(table).get();
      let rows = snap.exists() ? normalizeSnapshotRows<Record<string, unknown>>(snap.val()) : [];

      if (fromClientApi && table === "app_config") {
        rows = rows.filter((r) => !SENSITIVE_APP_CONFIG_KEYS.has(String(r.key ?? "")));
      }

      const filtered = applyFiltersAndOrder(rows, filters, orders, limit);

      let joinedTeams: Map<string, Record<string, unknown>> | undefined;
      if (select && select.includes("team:teams(")) {
        const teamSnap = await db.ref("teams").get();
        const teamRows = teamSnap.exists()
          ? normalizeSnapshotRows<Record<string, unknown>>(teamSnap.val())
          : [];
        joinedTeams = new Map(teamRows.map((t) => [String(t.id), t]));
      }

      const projected = projectColumns(filtered, select, joinedTeams);

      if (singleMode === "single") {
        if (projected.length === 0) {
          return { data: null, error: { message: `Row not found in ${table}` } };
        }
        return { data: projected[0], error: null };
      }
      if (singleMode === "maybeSingle") {
        return { data: projected[0] ?? null, error: null };
      }
      return { data: projected, error: null };
    }

    if (op === "insert" || op === "upsert") {
      const inputList = Array.isArray(values) ? values : [values];
      const now = new Date().toISOString();
      const written: Record<string, unknown>[] = [];

      for (const rawItem of inputList) {
        if (!rawItem || typeof rawItem !== "object") continue;
        const item = { ...(rawItem as Record<string, unknown>) };

        if (!SINGLETON_TABLES.has(table) && !KEYED_TABLES[table] && !item.id) {
          item.id = crypto.randomUUID();
        }
        if (SINGLETON_TABLES.has(table) && item.id === undefined) {
          item.id = 1;
        }
        if (!item.created_at && table !== "app_config" && !SINGLETON_TABLES.has(table)) {
          item.created_at = now;
        }

        const key = getRowRtdbKey(table, item);
        if (op === "upsert") {
          const existingSnap = await db.ref(`${table}/${key}`).get();
          const existing = existingSnap.exists()
            ? (existingSnap.val() as Record<string, unknown>)
            : {};
          const merged = { ...existing, ...item };
          await db.ref(`${table}/${key}`).set(merged);
          written.push(merged);
        } else {
          await db.ref(`${table}/${key}`).set(item);
          written.push(item);
        }

        // Notify public WebSocket listeners (e.g. /ground) instantly when Ground Studio state changes,
        // since direct client RTDB reads on app_config may be restricted by database rules.
        if (
          table === "app_config" &&
          (item.key === "ground_studio_live_state" || item.key === "ground_studio_saved_presets")
        ) {
          db.ref("broadcast_settings/1")
            .update({ ground_studio_sync_at: now })
            .catch(() => {});
        }
      }

      if (!select) {
        return { data: null, error: null };
      }
      const projected = projectColumns(written, select);
      if (singleMode === "single") {
        return { data: projected[0] ?? null, error: null };
      }
      if (singleMode === "maybeSingle") {
        return { data: projected[0] ?? null, error: null };
      }
      return { data: projected, error: null };
    }

    if (op === "update") {
      const patch = (values as Record<string, unknown>) ?? {};
      const snap = await db.ref(table).get();
      const rows = snap.exists() ? normalizeSnapshotRows<Record<string, unknown>>(snap.val()) : [];
      const matching = applyFiltersAndOrder(rows, filters, [], null);

      const updatedRows: Record<string, unknown>[] = [];
      await Promise.all(
        matching.map(async (row) => {
          const key = getRowRtdbKey(table, row);
          const merged = { ...row, ...patch };
          await db.ref(`${table}/${key}`).update(patch);
          updatedRows.push(merged);
        })
      );

      if (!select) {
        return { data: null, error: null };
      }
      const projected = projectColumns(updatedRows, select);
      if (singleMode === "single" || singleMode === "maybeSingle") {
        return { data: projected[0] ?? null, error: null };
      }
      return { data: projected, error: null };
    }

    if (op === "delete") {
      const snap = await db.ref(table).get();
      const rows = snap.exists() ? normalizeSnapshotRows<Record<string, unknown>>(snap.val()) : [];
      const matching = applyFiltersAndOrder(rows, filters, [], null);

      await Promise.all(
        matching.map((row) => {
          const key = getRowRtdbKey(table, row);
          return db.ref(`${table}/${encodeRtdbKey(key)}`).remove();
        })
      );

      if (!select) return { data: null, error: null };
      const projected = projectColumns(matching, select);
      return { data: projected, error: null };
    }

    return { data: null, error: { message: `Unsupported DB op: ${op}` } };
  } catch (err) {
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : `DB ${op} failed on ${table}` },
    };
  }
}
