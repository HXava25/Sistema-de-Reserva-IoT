import { Body, Controller, Delete, Get, Headers, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common'
import type { Request } from 'express'
import { ApplicationService } from './application.service.js'

@Controller()
export class ApplicationController {
  constructor(@Inject(ApplicationService) private readonly service: ApplicationService) {}

  @Get('policies')
  policies() { return this.service.policies() }

  @Get('health')
  health() { return this.service.health() }

  @Get('faculties')
  faculties() { return this.service.faculties() }

  @Get('availability')
  availability(@Query('resourceId') id = '', @Query('from') from = '', @Query('to') to = '') {
    return this.service.availability(id, from, to)
  }

  @Get('me')
  async getProfile(@Req() req: Request) {
    return this.service.profile(await this.service.authenticate(req))
  }

  @Patch('me')
  async patchProfile(@Req() req: Request, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.updateProfile(await this.service.authenticate(req), body, version)
  }

  @Get('admin/students')
  async students(@Req() req: Request) {
    return this.service.students(await this.service.authenticate(req))
  }

  @Patch('admin/students/:id')
  async editStudent(@Req() req: Request, @Param('id') id: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.editStudent(await this.service.authenticate(req), id, body, version)
  }

  @Post('admin/students/:id/:action')
  async studentState(@Req() req: Request, @Param('id') id: string, @Param('action') action: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.studentState(await this.service.authenticate(req), id, action, body, version)
  }

  @Get('admin/audit')
  async audit(@Req() req: Request) {
    return this.service.listAudit(await this.service.authenticate(req))
  }

  @Get('me/reservations')
  async ownReservations(@Req() req: Request) {
    return this.service.entries(await this.service.authenticate(req), 'reservation', false)
  }

  @Get('admin/reservations')
  async reservations(@Req() req: Request) {
    return this.service.entries(await this.service.authenticate(req), 'reservation', true)
  }

  @Post('reservations')
  async createReservation(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.service.createReservation(await this.service.authenticate(req), body)
  }

  @Post('me/reservations/:id/:action')
  async reservationAction(@Req() req: Request, @Param('id') id: string, @Param('action') action: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.transition(await this.service.authenticate(req), 'reservation', id, action, body, version)
  }

  @Post('admin/reservations/:id/:action')
  async adminReservationAction(@Req() req: Request, @Param('id') id: string, @Param('action') action: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.transition(await this.service.authenticate(req), 'reservation', id, action, body, version)
  }

  @Get('me/loans')
  async ownLoans(@Req() req: Request) {
    return this.service.entries(await this.service.authenticate(req), 'loan', false)
  }

  @Get('admin/loans')
  async loans(@Req() req: Request) {
    return this.service.entries(await this.service.authenticate(req), 'loan', true)
  }

  @Post('loans')
  async createLoan(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.service.createLoan(await this.service.authenticate(req), body)
  }

  @Post('me/loans/:id/:action')
  async loanAction(@Req() req: Request, @Param('id') id: string, @Param('action') action: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.transition(await this.service.authenticate(req), 'loan', id, action, body, version)
  }

  @Post('admin/loans/:id/:action')
  async adminLoanAction(@Req() req: Request, @Param('id') id: string, @Param('action') action: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.transition(await this.service.authenticate(req), 'loan', id, action, body, version)
  }

  @Get('admin/:kind')
  async privateAssets(@Req() req: Request, @Param('kind') kind: string) {
    return this.service.privateAssets(await this.service.authenticate(req), kind)
  }

  @Post('admin/laboratories')
  async createLaboratory(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.service.saveAsset(await this.service.authenticate(req), 'laboratories', undefined, body, 'POST')
  }

  @Post('admin/equipment')
  async createEquipment(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.service.saveAsset(await this.service.authenticate(req), 'equipment', undefined, body, 'POST')
  }

  @Post('admin/components')
  async createComponent(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.service.saveAsset(await this.service.authenticate(req), 'components', undefined, body, 'POST')
  }

  @Patch('admin/:kind/:id')
  async patchAsset(@Req() req: Request, @Param('kind') kind: string, @Param('id') id: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.saveAsset(await this.service.authenticate(req), kind, id, body, 'PATCH', version)
  }

  @Delete('admin/:kind/:id')
  async deleteAsset(@Req() req: Request, @Param('kind') kind: string, @Param('id') id: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.saveAsset(await this.service.authenticate(req), kind, id, body, 'DELETE', version)
  }

  @Post('admin/components/:id/adjustments')
  async adjustStock(@Req() req: Request, @Param('id') id: string, @Body() body: Record<string, unknown>, @Headers('if-match') version?: string) {
    return this.service.adjustStock(await this.service.authenticate(req), id, body, version)
  }

  @Get(':kind')
  async publicAssets(@Param('kind') kind: string) {
    return this.service.listAssets(kind)
  }
}
