import { Injectable } from '@nestjs/common';
import type {
  Notification as NotificationDto,
  NotificationListResponse,
  NotificationPreference as NotificationPreferenceDto,
  NotificationPreferenceListResponse,
  NotificationPreferenceResponse,
  NotificationResponse,
  NotificationBulkReadResponse,
  NotificationUnreadCountResponse,
} from '@ancastle/types';
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory as NotificationCategoryDto,
} from '@ancastle/types';
import type { NotificationQuery } from '@ancastle/validation';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  NotificationEventType,
  type NotificationPreference,
  type Prisma,
} from '../../generated/prisma/client.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { Permission } from '../authorization/permissions.js';
import { notificationEventPolicy } from './notification-job-policy.js';

const farmScopedEvents = new Set<NotificationEventType>([
  NotificationEventType.DELIVERY_DISPATCHED,
  NotificationEventType.DELIVERY_COMPLETED,
  NotificationEventType.DELIVERY_PARTIAL,
  NotificationEventType.DELIVERY_FAILED,
  NotificationEventType.DELIVERY_CANCELLED,
  NotificationEventType.DELIVERY_RESCHEDULED,
  NotificationEventType.DELIVERY_OVERDUE_REMINDER,
  NotificationEventType.POULTRY_MORTALITY_RECORDED,
  NotificationEventType.FLOCK_MATURITY_DUE,
  NotificationEventType.FLOCK_MORTALITY_THRESHOLD,
  NotificationEventType.FLOCK_FEED_INACTIVITY,
  NotificationEventType.INVENTORY_LOW_STOCK,
]);

const notificationSelect = {
  id: true,
  channel: true,
  createdAt: true,
  readAt: true,
  archivedAt: true,
  expiresAt: true,
  outboxEvent: {
    select: {
      farmId: true,
      eventType: true,
      severity: true,
      sourceType: true,
      sourceId: true,
      occurredAt: true,
    },
  },
} satisfies Prisma.NotificationSelect;

type NotificationWithSource = Prisma.NotificationGetPayload<{
  select: typeof notificationSelect;
}>;

function projectNotification(record: NotificationWithSource): NotificationDto {
  const event = record.outboxEvent;
  return {
    id: record.id,
    farmId: event.farmId,
    category: notificationEventPolicy(event.eventType).category,
    eventType: event.eventType,
    severity: event.severity,
    channel: record.channel,
    source: { type: event.sourceType, id: event.sourceId },
    occurredAt: event.occurredAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    readAt: record.readAt?.toISOString() ?? null,
    archivedAt: record.archivedAt?.toISOString() ?? null,
    expiresAt: record.expiresAt.toISOString(),
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async list(
    context: OrganizationContext,
    query: NotificationQuery,
  ): Promise<NotificationListResponse> {
    const where = await this.visibleWhere(context, this.prisma);
    const eventTypes = query.category
      ? Object.values(NotificationEventType).filter(
          (eventType) =>
            notificationEventPolicy(eventType).category === query.category,
        )
      : undefined;
    const filters: Prisma.NotificationWhereInput[] = [where];
    if (query.unreadOnly) filters.push({ readAt: null });
    if (eventTypes) {
      filters.push({ outboxEvent: { is: { eventType: { in: eventTypes } } } });
    }
    const filteredWhere: Prisma.NotificationWhereInput = { AND: filters };
    const skip = (query.page - 1) * query.pageSize;
    const [totalItems, records] = await Promise.all([
      this.prisma.notification.count({ where: filteredWhere }),
      this.prisma.notification.findMany({
        where: filteredWhere,
        select: notificationSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize,
      }),
    ]);

    return {
      data: records.map(projectNotification),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / query.pageSize),
      },
    };
  }

  async unreadCount(
    context: OrganizationContext,
  ): Promise<NotificationUnreadCountResponse> {
    const where = await this.visibleWhere(context, this.prisma);
    const unreadCount = await this.prisma.notification.count({
      where: { AND: [where, { readAt: null }] },
    });
    return { data: { unreadCount } };
  }

  async markRead(
    context: OrganizationContext,
    id: string,
    read: boolean,
  ): Promise<NotificationResponse> {
    return this.prisma.$transaction(async (transaction) => {
      const visible = await this.visibleWhere(context, transaction);
      const where: Prisma.NotificationWhereInput = {
        AND: [visible, { id }],
      };
      const current = await transaction.notification.findFirst({
        where,
        select: notificationSelect,
      });
      if (!current) throw this.notFound();

      if ((current.readAt !== null) !== read) {
        const result = await transaction.notification.updateMany({
          where: {
            AND: [where, { readAt: read ? null : { not: null } }],
          },
          data: { readAt: read ? new Date() : null },
        });
        if (result.count === 1) {
          const updated = await transaction.notification.findFirst({
            where,
            select: notificationSelect,
          });
          if (updated) return { data: projectNotification(updated) };
        }
      }

      return { data: projectNotification(current) };
    });
  }

  async markAllRead(
    context: OrganizationContext,
  ): Promise<NotificationBulkReadResponse> {
    const where = await this.visibleWhere(context, this.prisma);
    const result = await this.prisma.notification.updateMany({
      where: { AND: [where, { readAt: null }] },
      data: { readAt: new Date() },
    });
    return { data: { updatedCount: result.count } };
  }

  async listPreferences(
    context: OrganizationContext,
  ): Promise<NotificationPreferenceListResponse> {
    const preferences = await this.prisma.notificationPreference.findMany({
      where: {
        organizationId: context.organizationId,
        membershipId: context.membershipId,
      },
      select: { category: true, inAppEnabled: true, updatedAt: true },
    });
    const byCategory = new Map(
      preferences.map((item) => [item.category, item]),
    );
    return {
      data: NOTIFICATION_CATEGORIES.map((category) => {
        const saved = byCategory.get(category);
        return {
          category,
          inAppEnabled: saved?.inAppEnabled ?? true,
          updatedAt: saved?.updatedAt.toISOString() ?? null,
        };
      }),
    };
  }

  async updatePreference(
    context: OrganizationContext,
    category: NotificationCategoryDto,
    inAppEnabled: boolean,
  ): Promise<NotificationPreferenceResponse> {
    const preference = await this.prisma.notificationPreference.upsert({
      where: {
        organizationId_membershipId_category: {
          organizationId: context.organizationId,
          membershipId: context.membershipId,
          category,
        },
      },
      create: {
        organizationId: context.organizationId,
        membershipId: context.membershipId,
        category,
        inAppEnabled,
      },
      update: { inAppEnabled },
      select: { category: true, inAppEnabled: true, updatedAt: true },
    });
    return { data: this.projectPreference(preference) };
  }

  private async visibleWhere(
    context: OrganizationContext,
    database: PrismaService | Prisma.TransactionClient,
  ): Promise<Prisma.NotificationWhereInput> {
    const allowedEvents = Object.values(NotificationEventType).filter(
      (eventType) =>
        this.authorization.hasPermission(
          context.role,
          notificationEventPolicy(eventType).permission,
        ),
    );
    const organizationEvents = allowedEvents.filter(
      (eventType) => !farmScopedEvents.has(eventType),
    );
    const farmEvents = allowedEvents.filter((eventType) =>
      farmScopedEvents.has(eventType),
    );
    const branches: Prisma.NotificationWhereInput[] = [];

    if (organizationEvents.length > 0) {
      branches.push({
        outboxEvent: {
          is: { eventType: { in: organizationEvents }, farmId: null },
        },
      });
    }

    if (farmEvents.length > 0) {
      const canReadAllFarms = this.authorization.hasPermission(
        context.role,
        Permission.FARM_ACCESS_ALL,
      );
      const farmIds = canReadAllFarms
        ? (
            await database.farm.findMany({
              where: { organizationId: context.organizationId, isActive: true },
              select: { id: true },
            })
          ).map(({ id }) => id)
        : (
            await database.farmAccessAssignment.findMany({
              where: {
                organizationId: context.organizationId,
                membershipId: context.membershipId,
                isActive: true,
                farm: { isActive: true, organization: { isActive: true } },
              },
              select: { farmId: true },
            })
          ).map(({ farmId }) => farmId);

      if (farmIds.length > 0) {
        branches.push({
          outboxEvent: {
            is: {
              eventType: { in: farmEvents },
              farmId: { in: farmIds },
              farm: {
                is: { isActive: true, organization: { isActive: true } },
              },
            },
          },
        });
      }
    }

    return {
      organizationId: context.organizationId,
      recipientMembershipId: context.membershipId,
      archivedAt: null,
      expiresAt: { gt: new Date() },
      OR: branches,
    };
  }

  private projectPreference(
    preference: Pick<
      NotificationPreference,
      'category' | 'inAppEnabled' | 'updatedAt'
    >,
  ): NotificationPreferenceDto {
    return {
      category: preference.category,
      inAppEnabled: preference.inAppEnabled,
      updatedAt: preference.updatedAt.toISOString(),
    };
  }

  private notFound(): BusinessException {
    return new BusinessException('NOT_FOUND', 'Notification not found', 404);
  }
}
