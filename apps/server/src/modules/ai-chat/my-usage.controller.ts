import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { chatSpaces } from "@xpense/shared";
import { CurrentSessionContext } from "../../common/auth/current-session-context.decorator.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import {
  type MyConversationQuery,
  type MyPeriodQuery,
  type MyUsageQuery,
  myConversationSchema,
  myPeriodSchema,
  myUsageSchema,
} from "../ai-billing/dto/usage-query.dto.js";
import { UsageQueryService } from "../ai-billing/usage-query.service.js";
import { SessionAuthGuard } from "../iam/guards/session-auth.guard.js";
import { AiChatRepository } from "./ai-chat.repository.js";
import { scopedOwner } from "./chat-tool-scope.js";

@Controller("ai-usage/me")
@UseGuards(SessionAuthGuard)
export class MyUsageController {
  constructor(
    private readonly usage: UsageQueryService,
    private readonly chat: AiChatRepository,
  ) {}
  @Get()
  mine(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: myUsageSchema }) q: MyUsageQuery,
  ) {
    return this.usage.mine(auth, q);
  }
  @Get("periods/list")
  periods(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: myPeriodSchema }) q: MyPeriodQuery,
  ) {
    return this.usage.periods(auth, q);
  }
  @Get("conversations/list")
  async conversations(
    @CurrentSessionContext() auth: SessionAuthContext,
    @Query({ schema: myConversationSchema }) q: MyConversationQuery,
  ) {
    const { items, ...page } = await this.usage.conversations(auth, q);
    const titles = new Map<string, string>();
    for (const scope of chatSpaces) {
      const ids = items.flatMap((row) =>
        row.scope === scope && row.conversationId ? [row.conversationId] : [],
      );
      if (ids.length) {
        const visible = await this.chat.visibleTitles(scopedOwner(auth, scope), ids);
        for (const [id, title] of visible) titles.set(id, title);
      }
    }
    return {
      ...page,
      items: items.map(({ conversationId, scope: _, ...row }) => ({
        ...row,
        title: conversationId ? (titles.get(conversationId) ?? "当前无权查看") : null,
      })),
    };
  }
}
