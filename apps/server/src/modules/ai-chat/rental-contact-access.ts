import type {
  ContactField,
  PendingContactCandidate,
  RentalToolContext,
} from "./rental-tool-access.js";

const phoneTerms = [
  "联系电话",
  "手机号码",
  "电话号码",
  "手机号",
  "电话",
  "手机",
  "phone",
  "mobile",
];
const emailTerms = ["电子邮箱", "邮箱", "email", "e-mail"];
const broadContactTerms = ["联系方式", "联系信息", "联络方式", "怎么联系", "如何联系"];
const tenantTerms = "承租人|租客|租户|房客|联系人|tenant";
const requestTerms =
  "告诉我|提供|给我|发我|查(?:一下|下|询)?|查看|看看|获取|想要|需要|要|是多少|多少|是什么|怎么联系|如何联系";

/** 仅识别带承租方目标和明确询问动作的原话，属性名、备注和模型参数均不参与授权。 */
export function explicitContactFields(userMessage: string): ContactField[] {
  const message = userMessage.toLocaleLowerCase();
  const tenantContact = new RegExp(
    `(?:${tenantTerms})(?:[\\u4e00-\\u9fff]{2,8})?\\s*(?:的)?\\s*(?:${[
      ...broadContactTerms,
      ...phoneTerms,
      ...emailTerms,
    ].join(
      "|",
    )})|(?:${broadContactTerms.join("|")})(?:这位|该|这名)?(?:${tenantTerms})|(?:怎么|如何)联系(?:这位|这名|该)?(?:${tenantTerms})|租给了谁.{0,20}(?:怎么|如何)联系`,
    "i",
  );
  if (!tenantContact.test(message) || !new RegExp(requestTerms, "i").test(message)) return [];

  const requested = new Set<ContactField>();
  const broadContact = new RegExp(`(?:${broadContactTerms.join("|")})`, "i");
  if (broadContact.test(message) && !termIsNegated(message, broadContact)) {
    requested.add("phone");
    requested.add("email");
  }
  const phone = new RegExp(`(?:${phoneTerms.join("|")})`, "i");
  const email = new RegExp(`(?:${emailTerms.join("|")})`, "i");
  if (phone.test(message)) {
    if (termIsNegated(message, phone)) requested.delete("phone");
    else requested.add("phone");
  }
  if (email.test(message)) {
    if (termIsNegated(message, email)) requested.delete("email");
    else requested.add("email");
  }
  return ["phone", "email"].filter((field) =>
    requested.has(field as ContactField),
  ) as ContactField[];
}

/** 汇总本轮直接请求，或与服务端候选匹配的后续代词请求。 */
export function contactFieldsForRequest(context: RentalToolContext): ContactField[] {
  if (context.requestedFields) return [...context.requestedFields];
  const direct = explicitContactFields(context.userMessage);
  const pending = context.pendingContactAuthorization;
  if (direct.length > 0) return direct;
  if (!pending) return [];

  const followUp = followUpContactFields(context.userMessage);
  const selected = resolvePendingContactCandidate(context);
  if (followUp.length > 0) return selected ? followUp : [];
  if (isPureCandidateSelection(context.userMessage) && selected) return [...pending.fields];
  context.pendingContactAuthorization = undefined;
  return [];
}

/** 用于判断是否可以从最近的敏感答复恢复服务端联系人候选。 */
export function isExplicitContactFollowUp(userMessage: string): boolean {
  return (
    explicitContactFields(userMessage).length > 0 || followUpContactFields(userMessage).length > 0
  );
}

/** 只有原话同时精确指出合同号和承租人时才直接匹配该目标。 */
export function isExplicitContactTarget(
  userMessage: string,
  target: PendingContactCandidate,
): boolean {
  return (
    textMentionsContractNumber(userMessage, target.contractNumber) &&
    textMentionsTenantName(userMessage, target.tenantName)
  );
}

/** 仅供服务端候选授权判断，不接受包含其它业务请求的混合句。 */
export function isPureContactCandidateSelection(userMessage: string): boolean {
  return isPureCandidateSelection(userMessage);
}

/** 仅在用户的当前文字选择了唯一服务端候选时返回合同和承租人。 */
export function resolvePendingContactCandidate(
  context: Pick<RentalToolContext, "userMessage" | "pendingContactAuthorization"> &
    Partial<Pick<RentalToolContext, "currentTurnContactTargets">>,
): PendingContactCandidate | undefined {
  if (context.currentTurnContactTargets?.length === 1) {
    return context.currentTurnContactTargets[0];
  }
  const candidates = context.pendingContactAuthorization?.candidates ?? [];
  const selection = /第\s*([一二三四五六七八九十0-9]+)\s*(?:个|位)|^\s*([1-9][0-9]*)\s*$/.exec(
    context.userMessage,
  );
  if (!selection) return candidates.length === 1 ? candidates[0] : undefined;
  const ordinal = selection[1] ?? selection[2];
  if (!ordinal) return undefined;
  return candidates[chineseOrdinalToNumber(ordinal) - 1];
}

/** 核实联系方式目标来自原话，或等于用户选定的服务端候选。 */
export function isAuthorizedContactTarget(
  context: RentalToolContext,
  target: PendingContactCandidate,
): boolean {
  if (contactFieldsForRequest(context).length === 0) return false;
  if (isExplicitContactTarget(context.userMessage, target)) {
    return true;
  }
  const selected = context.requestedFields
    ? context.currentTurnContactTargets?.[0]
    : resolvePendingContactCandidate(context);
  return (
    selected?.contractNumber === target.contractNumber && selected.tenantName === target.tenantName
  );
}

export function followUpContactFields(userMessage: string): ContactField[] {
  const message = userMessage.toLocaleLowerCase();
  const hasReference =
    /(?:他|她|它|这位|这名|该承租人|该租客|上面|刚才|第\s*[一二三四五六七八九十0-9]+\s*(?:个|位))/.test(
      message,
    );
  if (!hasReference) return [];

  const fields = new Set<ContactField>();
  const broad = new RegExp(`(?:${broadContactTerms.join("|")})`, "i");
  if (broad.test(message) && !termIsNegated(message, broad)) {
    fields.add("phone");
    fields.add("email");
  }
  const phone = new RegExp(`(?:${phoneTerms.join("|")})`, "i");
  const email = new RegExp(`(?:${emailTerms.join("|")})`, "i");
  if (phone.test(message)) {
    if (termIsNegated(message, phone)) fields.delete("phone");
    else fields.add("phone");
  }
  if (email.test(message)) {
    if (termIsNegated(message, email)) fields.delete("email");
    else fields.add("email");
  }
  return ["phone", "email"].filter((field) => fields.has(field as ContactField)) as ContactField[];
}

function isPureCandidateSelection(userMessage: string): boolean {
  return /^\s*(?:(?:选择|选|就选)\s*)?(?:第\s*[一二三四五六七八九十0-9]+\s*(?:个|位|项)?|[1-9][0-9]*)(?:\s*(?:吧|就它|就这个))?\s*[。！!，,]?\s*$/.test(
    userMessage,
  );
}

function textMentionsContractNumber(message: string, contractNumber: string): boolean {
  const escaped = contractNumber.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^A-Za-z0-9])${escaped}(?=$|[^A-Za-z0-9])`, "i").test(message);
}

function textMentionsTenantName(message: string, tenantName: string): boolean {
  const normalizedMessage = message.toLocaleLowerCase().replace(/\s/g, "");
  const normalizedName = tenantName.toLocaleLowerCase().replace(/\s/g, "");
  const index = normalizedMessage.indexOf(normalizedName);
  if (index < 0) return false;
  const before = normalizedMessage.slice(0, index);
  const after = normalizedMessage.slice(index + normalizedName.length);
  const hasTargetBoundary =
    index === 0 ||
    /(?:承租人|租客|租户|房客|联系人|tenant)\s*(?:是|为|叫)?\s*$/.test(before) ||
    /(?:合同号|合同编号|合同|中|里|内|：|:|[，,、])\s*$/.test(before);
  const hasNameBoundary =
    after.length === 0 || /^(?:的|电话|手机|邮箱|联系方式|联系信息|[，,。！？!?;；\s])/.test(after);
  return hasTargetBoundary && hasNameBoundary;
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

function termIsNegated(message: string, term: RegExp): boolean {
  const match = term.exec(message);
  if (!match || match.index === undefined) return false;
  const following = message.slice(match.index + match[0].length);
  if (
    /^\s*(?:(?:和|及|、|与)(?:电话|手机|邮箱|电子邮箱))*\s*(?:先|暂时|都|也|就|还是|现在|请|暂且|暂|先暂时|先都)*\s*(?:不用|不要|不需要|无需|不查|不看|别|勿|算了)/.test(
      following,
    )
  )
    return true;
  const preceding = message.slice(Math.max(0, match.index - 48), match.index);
  const negations = [...preceding.matchAll(/(?:不要|不需要|无需|不用|别|不|勿)/g)];
  const lastNegation = negations.at(-1);
  if (!lastNegation || lastNegation.index === undefined) return false;
  const afterNegation = preceding.slice(lastNegation.index + lastNegation[0].length);
  return !/(?:但|但是|不过|改为|而是|只要|只需要|请改成)/.test(afterNegation);
}
