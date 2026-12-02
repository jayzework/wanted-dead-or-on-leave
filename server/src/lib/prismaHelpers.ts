import { pageMeta, paginate } from './http.js';

/** Drop keys whose value is `undefined`, so optional filters can be written as plain properties. */
export function compact<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

type FieldPath<W> = (keyof W & string) | `${keyof W & string}.${string}`;

/**
 * Case-insensitive "contains" search across several fields, for spreading into a `where`.
 * Dotted paths filter through a relation, e.g. `'poster.alias'`. Returns `{}` when there is no search.
 *
 *   where: { ...containsAny<Prisma.SightingWhereInput>(q.search, ['location', 'poster.alias']) }
 */
export function containsAny<W>(search: string | undefined, fields: FieldPath<W>[]): { OR?: W[] } {
  if (!search) return {};
  const match = { contains: search, mode: 'insensitive' as const };
  return {
    OR: fields.map(
      (path) => path.split('.').reduceRight<unknown>((inner, key) => ({ [key]: inner }), match) as W,
    ),
  };
}

/**
 * Run a page query and its total count in parallel and return the standard list envelope
 * `{ items, total, page, pageSize, totalPages }`.
 */
export async function paged<T>(
  { page, pageSize }: { page: number; pageSize: number },
  findMany: (window: { skip: number; take: number }) => PromiseLike<T[]>,
  count: () => PromiseLike<number>,
) {
  const [items, total] = await Promise.all([findMany(paginate(page, pageSize)), count()]);
  return { items, ...pageMeta(total, page, pageSize) };
}
