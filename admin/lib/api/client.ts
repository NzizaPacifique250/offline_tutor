import { cookies } from "next/headers";

const SESSION_COOKIE = "clevo_session";
const API_URL = process.env.CLEVO_API_URL ?? "http://127.0.0.1:3001";

export async function apiRequest(path: string, token: string | null, method = "GET", body?: unknown) {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data, error: response.ok ? null : { message: data?.error ?? "API request failed." } };
  } catch {
    return { ok: false, status: 503, data: null, error: { message: "The API is unavailable." } };
  }
}

type Filter = { column: string; op: "eq" | "gte" | "is"; value: unknown };
type Order = { column: string; ascending: boolean };

// The portal's existing pages retain their declarative query calls. This
// builder sends them to the Express API, which applies staff scope on every
// query; it does not connect to PostgreSQL from the browser.
class QueryBuilder implements PromiseLike<{ data: any; error: { message: string; code?: string } | null; count?: number }> {
  private columns = "*";
  private head = false;
  private filters: Filter[] = [];
  private orders: Order[] = [];
  private row: Record<string, unknown> | null = null;
  private action: "insert" | "update" | "delete" | null = null;
  private offset = 0;
  private max = 1000;
  private one = false;
  private maybe = false;

  constructor(private table: string, private token: string | null) {}
  select(columns = "*", options?: { count?: string; head?: boolean }) { this.columns = columns; this.head = !!options?.head; return this; }
  insert(row: Record<string, unknown>) { this.action = "insert"; this.row = row; return this; }
  update(row: Record<string, unknown>) { this.action = "update"; this.row = row; return this; }
  delete() { this.action = "delete"; return this; }
  eq(column: string, value: unknown) { this.filters.push({ column, op: "eq", value }); return this; }
  gte(column: string, value: unknown) { this.filters.push({ column, op: "gte", value }); return this; }
  is(column: string, value: unknown) { this.filters.push({ column, op: "is", value }); return this; }
  order(column: string, options?: { ascending?: boolean }) { this.orders.push({ column, ascending: options?.ascending !== false }); return this; }
  limit(n: number) { this.max = n; return this; }
  range(from: number, to: number) { this.offset = from; this.max = to - from + 1; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.maybe = true; return this; }

  private async execute() {
    const mutation = this.action !== null;
    const response = await apiRequest(mutation ? "/data/mutate" : "/data/query", this.token, "POST", {
      table: this.table, action: this.action, row: this.row, select: this.columns,
      filters: this.filters, orders: this.orders, limit: this.max, offset: this.offset, head: this.head,
    });
    if (!response.ok) return { data: null, error: response.error, count: 0 };
    const rows = response.data?.data;
    return { data: this.one || this.maybe ? rows?.[0] ?? null : rows, error: null, count: response.data?.count ?? null };
  }
  then<TResult1 = { data: any; error: { message: string; code?: string } | null; count?: number }, TResult2 = never>(
    onfulfilled?: ((value: { data: any; error: { message: string; code?: string } | null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export async function createClient() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? null;
  return {
    from: (table: string) => new QueryBuilder(table, token),
    rpc: async (name: string, args: Record<string, unknown>) => {
      const result = await apiRequest("/data/rpc", token, "POST", { name, args });
      return { data: result.data?.data ?? null, error: result.error };
    },
    token,
  };
}

export { SESSION_COOKIE };
