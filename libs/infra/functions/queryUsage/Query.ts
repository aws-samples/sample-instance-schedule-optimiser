export interface Query<Q, R> {
  queryName: Q;
  generateQueryString: (table: string, input: unknown) => string;
}
