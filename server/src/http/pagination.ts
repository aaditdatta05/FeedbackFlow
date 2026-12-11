import { z } from 'zod';

const pageNumber = (maximum: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(maximum));

export const paginationInput = {
  page: pageNumber(1_000_000)
    .optional()
    .transform((value) => value ?? 1),
  pageSize: pageNumber(50)
    .optional()
    .transform((value) => value ?? 20),
};

export function paginationMeta(page: number, pageSize: number, total: number) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}
