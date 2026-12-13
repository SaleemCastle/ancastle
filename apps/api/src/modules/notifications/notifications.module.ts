import { Module } from '@nestjs/common';
import { RedisModule } from '../../infrastructure/redis/redis.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { NotificationEventProcessor } from './notification-event-processor.js';
import { NotificationOutboxWorker } from './notification-outbox-worker.js';
import {
  EXTERNAL_NOTIFICATION_ADAPTERS,
  NotificationChannelBoundary,
} from './notification-channel-boundary.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [AuthModule, AuthorizationModule, RedisModule],
  controllers: [NotificationsController],
  providers: [
    { provide: EXTERNAL_NOTIFICATION_ADAPTERS, useValue: [] },
    NotificationChannelBoundary,
    NotificationEventProcessor,
    NotificationOutboxWorker,
    NotificationsService,
  ],
  exports: [NotificationEventProcessor],
})
export class NotificationsModule {}
