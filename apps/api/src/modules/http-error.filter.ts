import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common'

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse()
    const status = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR
  if (status === HttpStatus.INTERNAL_SERVER_ERROR) console.error(error)
    const body = error instanceof HttpException ? error.getResponse() : undefined
    const message =
      typeof body === 'string'
        ? body
        : body && typeof body === 'object' && 'message' in body
          ? (body as { message: unknown }).message
          : status === 500
            ? 'Error interno del servicio.'
            : 'Solicitud no válida.'
    response.status(status).json({
      code: status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED',
      message: Array.isArray(message) ? message.join(' ') : message,
    })
  }
}
