import { PrismaClient, type Prisma } from '@prisma/client';

export const prisma = new PrismaClient();
/** A Prisma client usable inside or outside `$transaction` (the root client satisfies it too). */
export type Tx = Prisma.TransactionClient;
