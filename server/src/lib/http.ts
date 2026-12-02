import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);
export const forbidden = (msg = 'You do not have permission to do that') => new HttpError(403, msg);
export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);

/** Parse and validate with zod, throwing a 400 with field errors on failure. */
export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw badRequest('Validation failed', result.error.flatten().fieldErrors);
  }
  return result.data;
}

export const idParam = z.coerce.number().int().positive();
export function getId(req: Request, name = 'id'): number {
  const r = idParam.safeParse(req.params[name]);
  if (!r.success) throw badRequest(`Invalid ${name}`);
  return r.data;
}

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});

export function paginate(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function pageMeta(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Accept multipart string values like "" as undefined for optional fields. */
export const optionalString = (max: number) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(max).optional());

/** Boolean that also accepts the multipart/query strings "true" / "false". */
export const formBoolean = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());

export const publicUserSelect = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  role: true,
} as const satisfies Prisma.UserSelect;

/** Compact poster summary embedded in sightings, investigations and the dashboard. */
export const posterBriefSelect = {
  id: true,
  alias: true,
  targetName: true,
  photoUrl: true,
  status: true,
} as const satisfies Prisma.WantedPosterSelect;
