import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { NotificationEventProcessor } from './notification-event-processor.js';
import { NotificationOutboxWorker } from './notification-outbox-worker.js';

@Module({
  imports: [AuthorizationModule],
  providers: [NotificationEventProcessor, NotificationOutboxWorker],
  exports: [NotificationEventProcessor],
})
export class NotificationsModule {}
