import rateLimit from 'express-rate-limit';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_request, response) {
    response.status(429).json({
      error: 'TOO_MANY_REQUESTS',
      message: 'Too many authentication requests. Try again later.',
    });
  },
});

export const passwordRecoveryRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_request, response) {
    response.status(429).json({
      error: 'TOO_MANY_REQUESTS',
      message: 'Too many password recovery requests. Try again later.',
    });
  },
});
