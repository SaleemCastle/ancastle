import { Injectable } from '@nestjs/common';
import {
  NotificationJobStatus,
  NotificationSeverity,
  type MembershipRole,
  type NotificationOutboxEvent,
  type Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { Permission } from '../authorization/permissions.js';
import { rolePermissions } from '../authorization/role-permissions.js';
import { notificationEventPolicy } from './notification-job-policy.js';

const NOTIFICATION_RETENTION_DAYS = 365;

@Injectable()
export class NotificationEventProcessor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async processClaimed(eventId: string, claimToken: string): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const event = await transaction.notificationOutboxEvent.findFirst({
        where: {
          id: eventId,
          status: NotificationJobStatus.PROCESSING,
          claimToken,
        },
      });

      if (!event) return;

      await this.fanOut(event, transaction);

      const completed = await transaction.notificationOutboxEvent.updateMany({
        where: {
          id: event.id,
          status: NotificationJobStatus.PROCESSING,
          claimToken,
        },
        data: {
          status: NotificationJobStatus.COMPLETED,
          processedAt: new Date(),
          lockedUntil: null,
          claimToken: null,
          lastFailureCode: null,
        },
      });

      if (completed.count !== 1) {
        throw new Error('NOTIFICATION_CLAIM_LOST');
      }
    });
  }

  private async fanOut(
    event: NotificationOutboxEvent,
    transaction: Prisma.TransactionClient,
  ): Promise<void> {
    const policy = notificationEventPolicy(event.eventType);
    const eligibleRoles = Object.entries(rolePermissions)
      .filter(([, permissions]) => permissions.includes(policy.permission))
      .map(([role]) => role);

    const memberships = await transaction.organizationMembership.findMany({
      where: {
        organizationId: event.organizationId,
        isActive: true,
        role: { in: eligibleRoles as MembershipRole[] },
        user: { isActive: true },
        organization: { isActive: true },
      },
      select: { id: true, role: true },
    });

    const roleWideFarmAccess = new Set(
      Object.entries(rolePermissions)
        .filter(([, permissions]) =>
          permissions.includes(Permission.FARM_ACCESS_ALL),
        )
        .map(([role]) => role),
    );
    let eligibleMemberships = memberships;

    if (event.farmId) {
      const [farm, assignments] = await Promise.all([
        transaction.farm.findFirst({
          where: {
            organizationId: event.organizationId,
            id: event.farmId,
            isActive: true,
            organization: { isActive: true },
          },
          select: { id: true },
        }),
        transaction.farmAccessAssignment.findMany({
          where: {
            organizationId: event.organizationId,
            farmId: event.farmId,
            isActive: true,
            membership: { isActive: true, user: { isActive: true } },
          },
          select: { membershipId: true },
        }),
      ]);

      if (!farm) return;
      const assignedMembershipIds = new Set(
        assignments.map(({ membershipId }) => membershipId),
      );
      eligibleMemberships = memberships.filter(
        (membership) =>
          roleWideFarmAccess.has(membership.role) ||
          assignedMembershipIds.has(membership.id),
      );
    }

    if (eligibleMemberships.length === 0) return;

    const preferences = await transaction.notificationPreference.findMany({
      where: {
        organizationId: event.organizationId,
        membershipId: { in: eligibleMemberships.map(({ id }) => id) },
        category: policy.category,
      },
      select: { membershipId: true, inAppEnabled: true },
    });
    const preferenceByMembership = new Map(
      preferences.map(({ membershipId, inAppEnabled }) => [
        membershipId,
        inAppEnabled,
      ]),
    );
    const recipients = eligibleMemberships
      .filter((membership) =>
        this.authorization.hasPermission(membership.role, policy.permission),
      )
      .filter((membership) => {
        const inAppEnabled = preferenceByMembership.get(membership.id);
        return (
          event.severity === NotificationSeverity.ACTION_REQUIRED ||
          inAppEnabled !== false
        );
      });

    if (recipients.length === 0) return;

    const createdAt = new Date();
    const expiresAt = new Date(createdAt);
    expiresAt.setUTCDate(expiresAt.getUTCDate() + NOTIFICATION_RETENTION_DAYS);

    await transaction.notification.createMany({
      data: recipients.map(({ id: recipientMembershipId }) => ({
        organizationId: event.organizationId,
        recipientMembershipId,
        outboxEventId: event.id,
        expiresAt,
      })),
      skipDuplicates: true,
    });
  }
}
