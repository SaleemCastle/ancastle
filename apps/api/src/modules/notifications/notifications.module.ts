import { Module } from '@nestjs/common';
import { RedisModule } from '../../infrastructure/redis/redis.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { NotificationEventProcessor } from './notification-event-processor.js';
import { NotificationOutboxWorker } from './notification-outbox-worker.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [AuthModule, AuthorizationModule, RedisModule],
  controllers: [NotificationsController],
  providers: [
    NotificationEventProcessor,
    NotificationOutboxWorker,
    NotificationsService,
  ],
  exports: [NotificationEventProcessor],
})
export class NotificationsModule {}
