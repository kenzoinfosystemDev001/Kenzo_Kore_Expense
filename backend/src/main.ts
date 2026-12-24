import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { appConfig } from './config/env';

async function bootstrap() {
  // Fail fast with a clear message if required secrets are missing
  appConfig.getJwtSecret();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Render (and most hosts) sit behind one proxy: use the real client IP for rate limits and audit logs
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Standard security headers. This is a JSON API, so the CSP can be strict.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Room for one small inline receipt when file storage isn't configured (uploads themselves are multipart)
  app.useBodyParser('json', { limit: '4mb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: true });

  // Let Prisma disconnect cleanly when the host restarts the service
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const corsOrigins = appConfig.corsOrigins;
  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin) {
        callback(null, true);
        return;
      }

      const cleanOrigin = origin.replace(/\/$/, '');

      // In development any localhost port is fine. Vite moves to 5174, 5175 and so on
      // when 5173 is busy, and a hard-coded port would silently break the login.
      // Production is unaffected: this is off unless NODE_ENV is development.
      const isLocalDev =
        appConfig.nodeEnv !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(cleanOrigin);

      // Exact configured origins, plus this project's own Vercel preview deployments
      const isAllowed =
        isLocalDev ||
        corsOrigins.includes(cleanOrigin) ||
        corsOrigins.includes('*') ||
        /^https:\/\/kenzo-kore-expense(-[a-z0-9-]+)?\.vercel\.app$/.test(cleanOrigin);

      if (isAllowed) {
        callback(null, true);
        return;
      }

      console.warn(`[CORS] Rejected Origin: ${origin}`);
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'baggage',
      'sentry-trace',
    ],
    // Auth uses the Authorization header, not cookies, so browsers never need to send credentials
    credentials: false,
    // Browsers may reuse a CORS preflight for 10 minutes instead of sending one before every request
    maxAge: 600,
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });

  const port = appConfig.port;
  await app.listen(port, '0.0.0.0');
  console.log(`Kenzo Kore Enterprise Backend listening on port: ${port} in ${appConfig.nodeEnv} mode`);
}

bootstrap();
