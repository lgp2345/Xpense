import { Injectable } from "@nestjs/common";
import type { AppDbTransaction } from "../../db/db.module.js";
import { ConversationUsageRepository } from "./conversation-usage.repository.js";
@Injectable()
export class ConversationUsageService {
  constructor(private readonly repository: ConversationUsageRepository) {}
  async markDeleted(tx: AppDbTransaction, userId: string, conversationId: string): Promise<void> {
    await this.repository.markDeleted(tx, userId, conversationId);
  }
}
