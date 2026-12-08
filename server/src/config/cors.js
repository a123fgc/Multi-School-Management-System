import cors from 'cors';
import { env } from './env.js';

export function createCorsOriginValidator(clientOrigins = env.clientOrigins, nodeEnv = env.nodeEnv) {
  const allowedOrigins = new Set(clientOrigins);
  if (nodeEnv !== 'production') {
    for (const host of ['localhost', '127.0.0.1']) {
      allowedOrigins.add(`http://${host}:5173`);
      allowedOrigins.add(`http://${host}:5174`);
    }
  }

  return (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  };
}

export const corsMiddleware = cors({
  origin: createCorsOriginValidator(),
});
