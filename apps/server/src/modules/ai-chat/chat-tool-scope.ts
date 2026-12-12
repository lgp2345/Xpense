import { ForbiddenException } from "@nestjs/common";
import type { SessionAuthContext } from "../../common/auth/session-auth-context.js";
import { type ChatOwner, chatOwner } from "./chat-space.js";

/** 个人会话的当前组织只用于授权过滤，不写入原有归属字段。 */
export function scopedOwner(auth: SessionAuthContext, space: ChatOwner["space"]): ChatOwner {
  const owner = chatOwner(auth, space);
  return {
    ...owner,
    activeOrganizationId: resolveToolScope(auth, owner).organizationId,
    viewer: auth,
  };
}
export function resolveToolScope(auth: SessionAuthContext, owner: ChatOwner) {
  const expected = chatOwner(auth, owner.space);
  if (expected.userId !== owner.userId || expected.organizationId !== owner.organizationId)
    throw new ForbiddenException("当前无权查看");
  return {
    userId: auth.userId,
    organizationId: owner.space === "platform" ? null : auth.organizationId,
    permissions: auth.permissions,
  };
}
export function scopeNotice(question: string) {
  if (/^\s*(?:确认|确定|同意|确认执行|确认提交)[。！!]?\s*$/.test(question))
    return "请核对任务预览，点击确认按钮后才会执行。";
  if (
    /收了多少|收了多少钱|收入多少|收了几多/.test(question) &&
    !/实际收款|实收|租金|扣除退款|净额|个人|记账|工资/.test(question)
  )
    return "请确认统计口径，您要查实际收款、仅租金，还是扣除退款后的净额？";
  if (/定时|每(?:天|周|月|年).*自动|自动按月/.test(question))
    return "暂不支持定时任务，未执行任何操作。";
  if (
    /(?:怎么|如何|怎样)(?:在系统中|在系统里)?(?:创建|新增|修改|删除|使用|操作|录入|出账|收款|退款)|使用说明/.test(
      question,
    )
  )
    return "目前暂不提供系统使用说明，可直接提出具体业务查询。";
}
