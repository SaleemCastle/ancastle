import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { FulfilmentsModule } from '../fulfilments/fulfilments.module.js';
import {
  DeliveryDriversController,
  DeliveryVehiclesController,
} from './delivery-directory.controller.js';
import { DeliveryDirectoryService } from './delivery-directory.service.js';
import { DeliveryRunsController } from './delivery-runs.controller.js';
import { DeliveryRunsService } from './delivery-runs.service.js';

@Module({
  imports: [AuthModule, AuthorizationModule, FulfilmentsModule],
  controllers: [
    DeliveryDriversController,
    DeliveryVehiclesController,
    DeliveryRunsController,
  ],
  providers: [DeliveryDirectoryService, DeliveryRunsService],
})
export class DeliveryDirectoryModule {}
