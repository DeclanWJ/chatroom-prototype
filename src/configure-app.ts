import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';

export function configureApp(app: INestApplication): void {
  app.enableCors({ origin: true });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}
