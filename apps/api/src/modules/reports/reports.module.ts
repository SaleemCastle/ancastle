import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { PoultryModule } from '../poultry/poultry.module.js';
import { FarmReportsController } from './farm-reports.controller.js';
import { OrganizationReportsController } from './organization-reports.controller.js';
import { FarmReportsService } from './farm-reports.service.js';

@Module({
  imports: [DatabaseModule, AuthModule, AuthorizationModule, PoultryModule],
  controllers: [FarmReportsController, OrganizationReportsController],
  providers: [FarmReportsService],
})
export class ReportsModule {}
