import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type {
  NotificationCategory,
  NotificationListResponse,
  NotificationPreferenceListResponse,
  NotificationPreferenceResponse,
  NotificationResponse,
  NotificationBulkReadResponse,
  NotificationUnreadCountResponse,
} from '@ancastle/types';
import {
  notificationCategorySchema,
  notificationQuerySchema,
  notificationReadCommandSchema,
  resourceIdSchema,
  updateNotificationPreferenceSchema,
  type NotificationQuery,
  type UpdateNotificationPreferenceInput,
} from '@ancastle/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthorizationGuard } from '../authorization/authorization.guard.js';
import { CurrentOrganization } from '../authorization/current-organization.decorator.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { Permission } from '../authorization/permissions.js';
import {
  OrganizationParam,
  RequirePermissions,
} from '../authorization/require-permissions.decorator.js';
import { NotificationsService } from './notifications.service.js';

@Controller('organizations/:organizationId')
@UseGuards(AuthGuard, AuthorizationGuard)
@OrganizationParam()
@RequirePermissions(Permission.ORGANIZATION_READ)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notifications')
  list(
    @CurrentOrganization() context: OrganizationContext,
    @Query(new ZodValidationPipe(notificationQuerySchema))
    query: NotificationQuery,
  ): Promise<NotificationListResponse> {
    return this.notifications.list(context, query);
  }

  @Get('notifications/unread-count')
  unreadCount(
    @CurrentOrganization() context: OrganizationContext,
  ): Promise<NotificationUnreadCountResponse> {
    return this.notifications.unreadCount(context);
  }

  @Post('notifications/read')
  @HttpCode(200)
  markAllRead(
    @CurrentOrganization() context: OrganizationContext,
    @Body(new ZodValidationPipe(notificationReadCommandSchema))
    _input: Record<string, never>,
  ): Promise<NotificationBulkReadResponse> {
    return this.notifications.markAllRead(context);
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(200)
  markRead(
    @CurrentOrganization() context: OrganizationContext,
    @Param('notificationId', new ZodValidationPipe(resourceIdSchema))
    id: string,
    @Body(new ZodValidationPipe(notificationReadCommandSchema))
    _input: Record<string, never>,
  ): Promise<NotificationResponse> {
    return this.notifications.markRead(context, id, true);
  }

  @Post('notifications/:notificationId/unread')
  @HttpCode(200)
  markUnread(
    @CurrentOrganization() context: OrganizationContext,
    @Param('notificationId', new ZodValidationPipe(resourceIdSchema))
    id: string,
    @Body(new ZodValidationPipe(notificationReadCommandSchema))
    _input: Record<string, never>,
  ): Promise<NotificationResponse> {
    return this.notifications.markRead(context, id, false);
  }

  @Get('notification-preferences')
  listPreferences(
    @CurrentOrganization() context: OrganizationContext,
  ): Promise<NotificationPreferenceListResponse> {
    return this.notifications.listPreferences(context);
  }

  @Patch('notification-preferences/:category')
  updatePreference(
    @CurrentOrganization() context: OrganizationContext,
    @Param('category', new ZodValidationPipe(notificationCategorySchema))
    category: NotificationCategory,
    @Body(new ZodValidationPipe(updateNotificationPreferenceSchema))
    input: UpdateNotificationPreferenceInput,
  ): Promise<NotificationPreferenceResponse> {
    return this.notifications.updatePreference(
      context,
      category,
      input.inAppEnabled,
    );
  }
}
