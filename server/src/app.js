import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { corsMiddleware } from './config/cors.js';
import { checkDatabaseConnection } from './config/database.js';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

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

app.use('/api', apiRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
