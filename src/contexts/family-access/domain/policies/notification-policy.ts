// src/contexts/family-access/domain/policies/notification-policy.ts
import { addDays } from "../../../../shared-kernel/domain/util/date.js";

// BG-07: cuánto se conservan las notificaciones y cuántas se devuelven por página
const NOTIFICATION_RETENTION_DAYS = 90;
const DEFAULT_NOTIFICATIONS_PAGE_SIZE = 20;
const MAX_NOTIFICATIONS_PAGE_SIZE = 50;

function notificationRetentionCutoff(now: Date): Date {
  return addDays(now, -NOTIFICATION_RETENTION_DAYS);
}

export {
  DEFAULT_NOTIFICATIONS_PAGE_SIZE,
  MAX_NOTIFICATIONS_PAGE_SIZE,
  NOTIFICATION_RETENTION_DAYS,
  notificationRetentionCutoff,
};
