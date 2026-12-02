// src/contexts/family-access/infrastructure/http/notification.routes.ts
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { MarkAllNotificationsReadUseCase } from "../../application/commands/mark-all-notifications-read.usecase.js";
import type { MarkNotificationReadUseCase } from "../../application/commands/mark-notification-read.usecase.js";
import type { GetMyNotificationsQuery } from "../../application/queries/get-my-notifications.query.js";
import type { GetUnreadNotificationsCountQuery } from "../../application/queries/get-unread-notifications-count.query.js";
import {
  DEFAULT_NOTIFICATIONS_PAGE_SIZE,
  MAX_NOTIFICATIONS_PAGE_SIZE,
} from "../../domain/policies/notification-policy.js";
import { NotificationId } from "../../domain/value-objects/notification-id.js";

interface NotificationRoutesDependencies {
  authenticate: preHandlerHookHandler;
  getMyNotificationsQuery: GetMyNotificationsQuery;
  getUnreadNotificationsCountQuery: GetUnreadNotificationsCountQuery;
  markNotificationReadUseCase: MarkNotificationReadUseCase;
  markAllNotificationsReadUseCase: MarkAllNotificationsReadUseCase;
}

function registerNotificationRoutes(
  app: FastifyInstance,
  deps: NotificationRoutesDependencies,
): void {
  app.get(
    "/me/notifications",
    {
      preHandler: [deps.authenticate],
      schema: {
        querystring: {
          type: "object",
          properties: {
            limit: {
              type: "integer",
              minimum: 1,
              maximum: MAX_NOTIFICATIONS_PAGE_SIZE,
              default: DEFAULT_NOTIFICATIONS_PAGE_SIZE,
            },
            offset: { type: "integer", minimum: 0, default: 0 },
          },
        },
      },
    },
    async (request, reply) => {
      const { limit, offset } = request.query as { limit: number; offset: number };
      const page = await deps.getMyNotificationsQuery.execute({
        userId: request.userId,
        limit,
        offset,
      });

      return reply.code(200).send({
        items: page.items.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
          ...(item.invitation
            ? {
                invitation: {
                  ...item.invitation,
                  expiresAt: item.invitation.expiresAt.toISOString(),
                },
              }
            : {}),
        })),
        total: page.total,
        limit: page.limit,
        offset: page.offset,
      });
    },
  );

  app.get(
    "/me/notifications/unread-count",
    { preHandler: [deps.authenticate] },
    async (request, reply) => {
      const count = await deps.getUnreadNotificationsCountQuery.execute({
        userId: request.userId,
      });
      return reply.code(200).send({ count });
    },
  );

  app.post(
    "/me/notifications/read-all",
    { preHandler: [deps.authenticate] },
    async (request, reply) => {
      await deps.markAllNotificationsReadUseCase.execute({ userId: request.userId });
      return reply.code(204).send();
    },
  );

  app.post(
    "/me/notifications/:notificationId/read",
    {
      preHandler: [deps.authenticate],
      schema: {
        params: {
          type: "object",
          required: ["notificationId"],
          properties: { notificationId: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const { notificationId } = request.params as { notificationId: string };
      await deps.markNotificationReadUseCase.execute({
        userId: request.userId,
        notificationId: NotificationId.of(notificationId),
      });
      return reply.code(204).send();
    },
  );
}

export type { NotificationRoutesDependencies };
export { registerNotificationRoutes };
