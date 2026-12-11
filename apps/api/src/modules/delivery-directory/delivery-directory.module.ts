import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import {
  DeliveryDriversController,
  DeliveryVehiclesController,
} from './delivery-directory.controller.js';
import { DeliveryDirectoryService } from './delivery-directory.service.js';

@Module({
  imports: [AuthModule, AuthorizationModule],
  controllers: [DeliveryDriversController, DeliveryVehiclesController],
  providers: [DeliveryDirectoryService],
})
export class DeliveryDirectoryModule {}
