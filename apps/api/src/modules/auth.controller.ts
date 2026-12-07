import { Body, Controller, Inject, Post, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { AuthService } from './auth.service.js'

@Controller()
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('auth/register')
  register(@Body() body: Record<string, unknown>, @Req() req: Request) {
    return this.auth.register(body, req)
  }

  @Post('auth/verify-email')
  verifyEmail(@Body() body: { token?: string }) {
    return this.auth.verifyEmail(body.token || '')
  }

  @Post('auth/resend-verification')
  resendVerification(@Body() body: { email?: string }, @Req() req: Request) {
    return this.auth.sendAccountToken(body.email || '', 'verify', req)
  }

  @Post('auth/forgot-password')
  forgotPassword(@Body() body: { email?: string }, @Req() req: Request) {
    return this.auth.sendAccountToken(body.email || '', 'reset', req)
  }

  @Post('auth/reset-password')
  resetPassword(@Body() body: { token?: string; newPassword?: string }, @Req() req: Request) {
    return this.auth.resetPassword(body.token || '', body.newPassword || '', req)
  }

  @Post('auth/login')
  studentLogin(@Body() body: { identifier?: string; password?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(body.identifier || '', body.password || '', 'student', req, res)
  }

  @Post('admin/login')
  adminLogin(@Body() body: { username?: string; password?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(body.username || '', body.password || '', 'admin', req, res)
  }

  @Post('auth/refresh')
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.refresh(req, res)
  }

  @Post('auth/logout')
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.logout(req, res)
  }
}
