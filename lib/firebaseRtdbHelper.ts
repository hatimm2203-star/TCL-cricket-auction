export const SINGLETON_TABLES = new Set([
  "auction_state",
  "auction_settings",
  "broadcast_settings",
  "broadcast_security",
  "camera_broadcast_config",
  "tcl_rule_config",
]);

export const KEYED_TABLES: Record<string, string> = {
  app_config: "key",
  camera_slots: "slot_number",
};

export const PRIVATE_READ_TABLES = new Set([
  "broadcast_security",
  "broadcast_sessions",
  "camera_sessions",
  "portal_users",
  "portal_sessions",
]);

export function encodeRtdbKey(raw: string): string {
  return raw
    .replace(/%/g, "%25")
    .replace(/\./g, "%2E")
    .replace(/#/g, "%23")
    .replace(/\$/g, "%24")
    .replace(/\[/g, "%5B")
    .replace(/\]/g, "%5D")
    .replace(/\//g, "%2F");
}

export function getRowKeyField(table: string): string {
  if (KEYED_TABLES[table]) return KEYED_TABLES[table];
  return "id";
}

export function getRowRtdbKey(table: string, row: Record<string, unknown>): string {
  if (SINGLETON_TABLES.has(table)) return "1";
  const field = getRowKeyField(table);
  const val = row[field];
  if (val === undefined || val === null || val === "") {
    throw new Error(`Missing key field "${field}" for table "${table}"`);
  }
  return encodeRtdbKey(String(val));
}

export function normalizeSnapshotRows<T = Record<string, unknown>>(raw: unknown): T[] {
  if (!raw || typeof raw !== "object") return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is T => item !== null && item !== undefined);
  }
  return Object.values(raw as Record<string, T>).filter(
    (item): item is T => item !== null && item !== undefined
  );
}

export interface QueryFilter {
  op: "eq" | "neq" | "in" | "like";
  column: string;
  value: unknown;
}

export interface QueryOrder {
  column: string;
  ascending: boolean;
  nullsFirst?: boolean;
}

export function applyFiltersAndOrder<T extends Record<string, unknown>>(
  rows: T[],
  filters: QueryFilter[],
  orders: QueryOrder[],
  limitCount?: number | null
): T[] {
  let out = rows.filter((row) => {
    for (const f of filters) {
      const actual = row[f.column];
      if (f.op === "eq") {
        if (f.value === null) {
          if (actual !== null && actual !== undefined) return false;
        } else if (actual !== f.value) {
          return false;
        }
      } else if (f.op === "neq") {
        if (f.value === null) {
          if (actual === null || actual === undefined) return false;
        } else if (actual === f.value) {
          return false;
        }
      } else if (f.op === "in") {
        const list = Array.isArray(f.value) ? f.value : [];
        if (!list.includes(actual)) return false;
      } else if (f.op === "like") {
        const pattern = String(f.value ?? "")
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/%/g, ".*")
          .replace(/_/g, ".");
        if (!new RegExp(`^${pattern}$`).test(String(actual ?? ""))) return false;
      }
    }
    return true;
  });

  if (orders.length > 0) {
    out = [...out].sort((a, b) => {
      for (const ord of orders) {
        const va = a[ord.column];
        const vb = b[ord.column];
        const aNull = va === null || va === undefined;
        const bNull = vb === null || vb === undefined;
        if (aNull && bNull) continue;
        if (aNull) return ord.nullsFirst === false ? 1 : -1;
        if (bNull) return ord.nullsFirst === false ? -1 : 1;

        let cmp = 0;
        if (typeof va === "number" && typeof vb === "number") {
          cmp = va - vb;
        } else if (typeof va === "boolean" && typeof vb === "boolean") {
          cmp = Number(va) - Number(vb);
        } else {
          cmp = String(va).localeCompare(String(vb));
        }
        if (cmp !== 0) return ord.ascending ? cmp : -cmp;
      }
      return 0;
    });
  }

  if (typeof limitCount === "number" && limitCount >= 0) {
    out = out.slice(0, limitCount);
  }

  return out;
}

export function projectColumns<T extends Record<string, unknown>>(
  rows: T[],
  selectExpr?: string | null,
  joinedTeamsById?: Map<string, Record<string, unknown>>
): Record<string, unknown>[] {
  const raw = (selectExpr ?? "*").trim();
  const wantsTeamJoin = raw.includes("team:teams(") && joinedTeamsById;

  const cleanedCols = raw
    .replace(/team:teams\([^)]*\)/g, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const selectAll = cleanedCols.length === 0 || cleanedCols.includes("*");

  return rows.map((row) => {
    const base: Record<string, unknown> = selectAll ? { ...row } : {};
    if (!selectAll) {
      for (const col of cleanedCols) {
        base[col] = row[col] ?? null;
      }
    }
    if (wantsTeamJoin && joinedTeamsById) {
      const tid = row.team_id ? String(row.team_id) : "";
      base.team = tid ? joinedTeamsById.get(tid) ?? null : null;
    }
    return base;
  });
}
