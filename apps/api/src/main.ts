import 'reflect-metadata'
import 'dotenv/config'
import { NestFactory } from '@nestjs/core'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import type { NextFunction, Request, Response } from 'express'
import { AppModule } from './modules/app.module.js'
import { HttpErrorFilter } from './modules/http-error.filter.js'
import { Database } from './database.js'

async function bootstrap() {
  if (!process.env.DATABASE_URL) throw new Error('Configura DATABASE_URL en apps/api/.env antes de iniciar la API.')
  if (process.env.DATABASE_URL.includes('REPLACE_WITH'))
    throw new Error('Reemplaza la contraseña de ejemplo de DATABASE_URL en apps/api/.env.')
  const app = await NestFactory.create(AppModule, { cors: false })
  app.setGlobalPrefix('api/v1')
  app.use(helmet())
  app.use(cookieParser())
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/v1/') && req.method !== 'OPTIONS' && req.headers['x-fis-request'] !== '1') {
      res.status(403).json({ code: 'REQUEST_HEADER_REQUIRED', message: 'Solicitud no permitida.' })
      return
    }
    next()
  })
  app.enableCors({
    origin: (process.env.WEB_ORIGIN || 'http://127.0.0.1:5173').split(','),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'If-Match', 'Idempotency-Key', 'X-FIS-Request'],
  })
  app.useGlobalFilters(new HttpErrorFilter())
  try {
    await app.get(Database).query('SELECT 1')
  } catch {
    await app.close()
    throw new Error('No se pudo conectar con PostgreSQL. Revisa DATABASE_URL y que el servicio esté iniciado.')
  }
  await app.listen(Number(process.env.API_PORT || 3000), process.env.API_HOST || '127.0.0.1')
}

void bootstrap()
