import { BadRequestException, ForbiddenException } from "@nestjs/common";
import type { ChatSpace, PermissionKey } from "@xpense/shared";
import type { z } from "zod";

import type { AuthContext } from "../../common/auth/auth-context.js";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { apiErrorCodes } from "../../common/errors/api-error.js";
import type { ChatReplyAccess } from "./chat-reply-access.js";
import { contactFieldsForRequest } from "./rental-contact-access.js";

export {
  contactFieldsForRequest,
  explicitContactFields,
  isAuthorizedContactTarget,
  isExplicitContactFollowUp,
  isExplicitContactTarget,
  isPureContactCandidateSelection,
  resolvePendingContactCandidate,
} from "./rental-contact-access.js";

export type ContactField = "phone" | "email";
export type PendingContactCandidate = { contractNumber: string; tenantName: string };
export type PendingContactAuthorization = {
  fields: readonly ContactField[];
  /** 已由服务端列出的候选，不能由模型参数补入或改写。 */
  candidates: readonly PendingContactCandidate[];
};
export type PendingSpaceCandidate = {
  propertyId: string;
  spaceId: string;
  path: readonly string[];
};

export type RentalToolContext = {
  /** 由生成入口重新解析的当前会话身份，工具不得从模型参数构造身份。 */
  authContext: SessionAuthContext;
  chatSpace: ChatSpace;
  /** 本轮用户原话，用于服务端请求意图门控。 */
  userMessage: string;
  /** 仅由服务端从先前租赁候选构造，用于联系方式后续请求。 */
  pendingContactAuthorization?: PendingContactAuthorization;
  /** 仅由服务端从先前租赁候选构造，用于用户跨轮选择房间。 */
  pendingSpaceCandidates?: readonly PendingSpaceCandidate[];
  requestedFields?: readonly ContactField[];
  nextContact?: PendingContactAuthorization;
  /** 本轮用户从服务端房间候选中选出的唯一目标。 */
  currentTurnSpaceTargets?: readonly PendingSpaceCandidate[];
  /** 本轮用户从服务端合同候选中选出的唯一目标。 */
  currentTurnContactTargets?: readonly PendingContactCandidate[];
  /** 只在当前生成生命周期内累计多房产搜索结果，不跨轮恢复。 */
  currentSpaceSearchCandidates?: PendingSpaceCandidate[];
  /** 当前轮所有房产搜索页均完整时才允许使用累计候选。 */
  currentSpaceSearchComplete?: boolean;
};

export type RentalToolPresentation = {
  name: string;
  description: string;
  inputSchema: z.ZodType;
};

export type RentalToolDefinition = RentalToolPresentation & {
  requiredPermissions: readonly PermissionKey[];
  requiresExplicitContactRequest: boolean;
  invoke(context: RentalToolContext, input: unknown): Promise<unknown>;
};

type RentalToolDefinitionInput<Schema extends z.ZodType> = {
  name: string;
  description: string;
  inputSchema: Schema;
  requiredPermissions: readonly PermissionKey[];
  requiresExplicitContactRequest?: boolean;
  execute(context: RentalToolContext, input: z.output<Schema>): Promise<unknown>;
};

export type RentalToolExecutionResult = {
  content: unknown;
  access: ChatReplyAccess;
};

/** 将经过入口校验的组织身份转换为租赁服务使用的认证上下文。 */
export function requireOrganizationAuthContext(context: RentalToolContext): AuthContext {
  if (context.chatSpace !== "organization" || context.authContext.accessScope !== "organization") {
    throw new ForbiddenException({
      code: apiErrorCodes.forbidden,
      message: "租赁工具仅支持组织会话",
    });
  }
  return context.authContext;
}

/** 定义严格解析入参的租赁工具；权限由注册表在调用 handler 前检查。 */
export function defineRentalTool<Schema extends z.ZodType>(
  definition: RentalToolDefinitionInput<Schema>,
): RentalToolDefinition {
  return {
    name: definition.name,
    description: definition.description,
    inputSchema: definition.inputSchema,
    requiredPermissions: definition.requiredPermissions,
    requiresExplicitContactRequest: definition.requiresExplicitContactRequest ?? false,
    invoke: (context, input) => definition.execute(context, definition.inputSchema.parse(input)),
  };
}

/** 从服务端候选中解析用户的空间选择，不接受未列出的模型标识。 */
export function resolvePendingSpaceCandidate(
  context: Pick<RentalToolContext, "userMessage" | "pendingSpaceCandidates"> &
    Partial<Pick<RentalToolContext, "currentTurnSpaceTargets">>,
): PendingSpaceCandidate | undefined {
  if (context.currentTurnSpaceTargets?.length === 1) return context.currentTurnSpaceTargets[0];
  const candidates = context.pendingSpaceCandidates ?? [];
  if (candidates.length === 0) return undefined;
  const selection = /第\s*([一二三四五六七八九十0-9]+)\s*(?:个|位)|^\s*([1-9][0-9]*)\s*$/.exec(
    context.userMessage,
  );
  if (selection) {
    const ordinal = selection[1] ?? selection[2];
    if (!ordinal) return undefined;
    return candidates[chineseOrdinalToNumber(ordinal) - 1];
  }
  const message = normalizeText(context.userMessage);
  const paths = candidates.map((candidate) => candidate.path.map(normalizeText));
  const mentioned = [...new Set(paths.flat())].filter((part) => {
    const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      (/^\d/.test(part) ? "(?<!\\d)" : "") + escaped + (/\d$/.test(part) ? "(?!\\d)" : ""),
    ).test(message);
  });
  if (mentioned.length) {
    const matches = candidates.filter((_, i) =>
      mentioned.every((part) => paths[i]?.includes(part)),
    );
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (
    candidates.length === 1 &&
    /(?:这间|这个房间|这处|这套|那个房间|那间|刚才|上面|前一个|后一个)/.test(context.userMessage)
  ) {
    return candidates[0];
  }
  return undefined;
}

/** 判断联系方式工具结果是否真的包含了对外返回的电话或邮箱。 */
export function hasReturnedContactData(content: unknown): boolean {
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;
  const result = content as { status?: unknown; contacts?: unknown };
  if (result.status !== "found" || !Array.isArray(result.contacts)) return false;
  return result.contacts.some((contact: unknown) => {
    if (!contact || typeof contact !== "object" || Array.isArray(contact)) return false;
    const entry = contact as { type?: unknown; value?: unknown };
    return (
      (entry.type === "phone" || entry.type === "email") &&
      typeof entry.value === "string" &&
      entry.value.trim().length > 0
    );
  });
}

function normalizeText(value: string): string {
  return value.toLocaleLowerCase().replace(/[\s-]/g, "");
}

function chineseOrdinalToNumber(value: string): number {
  const numerals: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
  };
  return numerals[value] ?? Number(value);
}

export function createRentalToolRegistry(definitions: readonly RentalToolDefinition[]) {
  const definitionsByName = new Map<string, RentalToolDefinition>();
  for (const definition of definitions) {
    if (definitionsByName.has(definition.name)) {
      throw new Error(`Duplicate rental tool name: ${definition.name}`);
    }
    definitionsByName.set(definition.name, definition);
  }

  const isAvailable = (context: RentalToolContext, definition: RentalToolDefinition): boolean => {
    const identity = context.authContext;
    const isOrganizationContext =
      context.chatSpace === "organization" &&
      identity.accessScope === "organization" &&
      Boolean(identity.organizationId);
    const hasPermissions =
      identity.isSuperAdmin ||
      definition.requiredPermissions.every((permission) =>
        identity.permissions.includes(permission),
      );
    const contactWasExplicitlyRequested =
      !definition.requiresExplicitContactRequest || contactFieldsForRequest(context).length > 0;
    return isOrganizationContext && hasPermissions && contactWasExplicitlyRequested;
  };

  return {
    /** 返回当前组织会话实际可用的声明，模型看不到身份、权限或 gate 参数。 */
    listAvailable(context: RentalToolContext): RentalToolPresentation[] {
      return [...definitionsByName.values()]
        .filter((definition) => isAvailable(context, definition))
        .map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
    },

    /** 每次执行都重查权限，再由工具 schema 严格解析模型参数。 */
    async execute(
      context: RentalToolContext,
      name: string,
      input: unknown,
    ): Promise<RentalToolExecutionResult> {
      const definition = definitionsByName.get(name);
      if (!definition) {
        throw new BadRequestException({
          code: apiErrorCodes.validationFailed,
          message: "不支持的租赁工具",
        });
      }
      if (!isAvailable(context, definition)) {
        throw new ForbiddenException({ code: apiErrorCodes.forbidden, message: "缺少所需权限" });
      }
      try {
        const content = await definition.invoke(context, input);
        return {
          content,
          access: {
            requiredPermissions: [...definition.requiredPermissions],
            containsContact: hasReturnedContactData(content),
          },
        };
      } catch (error) {
        if (error instanceof Error && error.name === "ZodError") {
          throw new BadRequestException({
            code: apiErrorCodes.validationFailed,
            message: "参数校验失败",
          });
        }
        throw error;
      }
    },
  };
}
