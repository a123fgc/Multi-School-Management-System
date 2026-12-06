import { AuthError } from '../utils/authError.js';

export function validate(schema, property = 'body') {
  return (request, _response, next) => {
    const result = schema.safeParse(request[property]);
    if (!result.success) {
      const error = new AuthError('Request validation failed.', 400, 'VALIDATION_ERROR');
      error.details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      next(error);
      return;
    }

    Object.defineProperty(request, property, {
      configurable: true,
      enumerable: true,
      writable: true,
      value: result.data,
    });
    next();
  };
}
