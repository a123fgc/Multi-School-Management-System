import { AuthError } from '../utils/authError.js';

export function notFoundHandler(request, _response, next) {
  const error = new AuthError(
    `Route ${request.method} ${request.path} was not found.`,
    404,
    'NOT_FOUND',
  );
  next(error);
}

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AuthError) {
    if (error.statusCode >= 500) {
      console.error(`${error.code}: ${error.message}`);
    }
    response.status(error.statusCode).json({
      error: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    });
    return;
  }

  if (error.code === '23514' && error.constraint === 'schools_maximum_count') {
    response.status(409).json({
      error: 'SCHOOL_LIMIT_REACHED',
      message: 'The configured platform school limit has been reached.',
    });
    return;
  }

  console.error('Unhandled request error:', error);
  response.status(500).json({
    error: 'INTERNAL_SERVER_ERROR',
    message: 'Internal server error.',
  });
}
