import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableCors({
    origin: (origin, cb) => {
      if (
        !origin ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:') ||
        origin.startsWith('chrome-extension://')
      ) {
        cb(null, true);
      } else {
        cb(null, false);
      }
    },
  });
  const port = process.env['PORT'] ?? 3000;
  await app.listen(port);
}

bootstrap();
