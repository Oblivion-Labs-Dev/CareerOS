import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    origin.startsWith('chrome-extension://') ||
    origin === 'https://careeros.sutra.run'
  ) {
    return true;
  }
  const extra = (process.env['CAREEROS_ALLOWED_ORIGINS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return extra.includes(origin);
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // Support Chrome Private Network Access preflights when https://careeros.sutra.run calls local runner
  app.use(
    (
      req: { headers: Record<string, string | string[] | undefined> },
      res: { setHeader: (name: string, value: string) => void },
      next: () => void,
    ) => {
      const originHeader = req.headers['origin'];
      const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
      if (isAllowedOrigin(origin) && req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      next();
    },
  );

  app.enableCors({
    origin: (origin, cb) => {
      cb(null, isAllowedOrigin(origin));
    },
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  const port = Number(process.env['PORT'] ?? 3000);
  const host = process.env['HOST'] ?? '127.0.0.1';
  await app.listen(port, host);
}

bootstrap();
