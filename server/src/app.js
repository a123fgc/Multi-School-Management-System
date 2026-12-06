import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { corsMiddleware } from './config/cors.js';
import { checkDatabaseConnection } from './config/database.js';
import { env } from './config/env.js';

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(corsMiddleware);
app.use(express.json({ limit: '1mb' }));
app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

app.get('/api/health', async (_request, response) => {
  try {
    await checkDatabaseConnection();
    response.status(200).json({
      status: 'ok',
      service: 'school-management-api',
      timestamp: new Date().toISOString(),
      database: { status: 'connected' },
    });
  } catch (error) {
    console.error('Health check could not reach PostgreSQL:', error.message);
    response.status(503).json({
      status: 'degraded',
      service: 'school-management-api',
      timestamp: new Date().toISOString(),
      database: { status: 'unavailable' },
    });
  }
});

app.use((_request, response) => {
  response.status(404).json({ error: 'Route not found.' });
});

app.use((error, _request, response, _next) => {
  console.error('Unhandled request error:', error);
  response.status(500).json({ error: 'Internal server error.' });
});

export default app;
