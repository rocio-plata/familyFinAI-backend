// src/contexts/family-access/application/commands/mark-all-notifications-read.usecase.ts
import type { NotificationRepository } from "../../domain/repositories/notification.repository.js";
import type { UserId } from "../../domain/value-objects/user-id.js";

interface MarkAllNotificationsReadCommand {
  userId: UserId;
}

// BG-03: idempotente; las INVITATION_RECEIVED pendientes no se tocan porque no se guardan
class MarkAllNotificationsReadUseCase {
  constructor(private readonly notificationRepository: NotificationRepository) {}

  async execute(command: MarkAllNotificationsReadCommand): Promise<void> {
    await this.notificationRepository.markAllAsRead(command.userId, new Date());
  }
}

export type { MarkAllNotificationsReadCommand };
export { MarkAllNotificationsReadUseCase };
