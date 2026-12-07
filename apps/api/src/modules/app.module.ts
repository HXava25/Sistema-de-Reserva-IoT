import { Module } from '@nestjs/common'
import { DatabaseModule } from '../database.module.js'
import { AuthModule } from './auth.module.js'
import { ApplicationController } from './application.controller.js'
import { ApplicationService } from './application.service.js'

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ApplicationController],
  providers: [ApplicationService],
})
export class AppModule {}
