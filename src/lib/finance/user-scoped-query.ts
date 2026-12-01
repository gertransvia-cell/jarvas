type UserRow = Record<string, unknown>;
type UserSingleResult = { data: UserRow | null; error: { message: string } | null };
type UserQueryResult = {
  data: UserRow[] | UserRow | null;
  error: { message: string } | null;
};
type UserQuery = PromiseLike<UserQueryResult> & {
  select(columns?: string): UserQuery;
  order(column: string, options?: { ascending?: boolean }): UserQuery;
  eq(column: string, value: unknown): UserQuery;
  single(): Promise<UserSingleResult>;
  maybeSingle(): Promise<UserSingleResult>;
};
type UserTable = {
  select(columns?: string): UserQuery;
  insert(values: UserRow): UserQuery;
  update(values: UserRow): UserQuery;
  delete(): UserQuery;
  upsert(values: UserRow, options?: { onConflict?: string }): UserQuery;
};
type UserScopedQueryClient = { from(table: string): UserTable };

export function asUserScopedQuery(client: unknown): UserScopedQueryClient {
  return client as UserScopedQueryClient;
}
