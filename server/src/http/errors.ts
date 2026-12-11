import type { ErrorRequestHandler } from 'express';
import type { ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function parseInput<T>(schema: ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join('.');
    throw new HttpError(400, 'VALIDATION_ERROR', field ? `${field}: ${issue.message}` : 'Invalid input.');
  }
  return result.data;
}

export const handleError: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  let failure = new HttpError(500, 'INTERNAL_ERROR', 'Something went wrong.');
  if (error instanceof HttpError) {
    failure = error;
  } else if (error instanceof Error && 'type' in error) {
    if (error.type === 'entity.parse.failed') {
      failure = new HttpError(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
    } else if (error.type === 'entity.too.large') {
      failure = new HttpError(413, 'BODY_TOO_LARGE', 'Request body is too large.');
    } else if (error.type === 'charset.unsupported' || error.type === 'encoding.unsupported') {
      failure = new HttpError(415, 'UNSUPPORTED_ENCODING', 'Request body encoding is unsupported.');
    }
  }

  response.status(failure.status).json({
    success: false,
    error: { code: failure.code, message: failure.message },
  });
};
