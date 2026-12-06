# 组织 AI 助手租赁工具实施计划

> 执行者按 Task 顺序完成红灯测试、实现、验证和中文提交。单线程执行使用 `executing-plans`，逐项委派与评审使用 `subagent-driven-development`。

**目标**　组织经办人在现有聊天助手中，按其业务权限查房源、合同、承租方联系方式、已出账单，并预览押金与周期账单。

**架构**　聊天模块管理模型、消息及权限依赖。租赁模块提供有限的查询和预览入口，IAM 解释当前身份和权限。客户端继续用现有流式协议与聊天组件展示回复。

**技术栈**　使用已安装的 NestJS、Drizzle、PostgreSQL、Zod、`@langchain/openai`、`@langchain/core`、React、TanStack Query 和 shadcn/ui Base UI。

**设计依据**　工具、权限组合和验收场景以[已确认的设计](../specs/2026-12-03-ai-chat-rental-tools-design.md)为准。

## 执行约定

- 每个 Task 独立提交。先运行该 Task 的失败用例，确认命中预期缺口，实现后重跑至通过。对本 Task 修改且 Biome 支持的文件逐一列出运行 `pnpm exec biome check --write`，再运行 `git diff --check`。按具体路径暂存本 Task 产物，检查 `git diff --cached --check` 和暂存范围，使用该 Task 列出的中文提交信息。Git 前缀沿用仓库约定。
- 数据结构与 migration 文件在同一 Task 交付。生成迁移文件和对业务数据库执行迁移是两个动作。数据库集成验证沿用仓库的隔离测试库入口，记录实际运行与跳过的用例。
- 模型只能调用设计权限表中的操作。以认证会话决定用户与组织，执行时重新解析权限。金额、币种、日历日、可租与计费规则以业务服务的结果为准。
- 前端调整前先核对 shadcn/ui 官方目录，再核对仓库已有组件。本次核对结果见 Task 6。全程使用模拟模型与合成租赁数据完成自动化测试。

## 重点回归

| 条件 | 预期 | 对应 Task |
| --- | --- | --- |
| 撤权前总结过业务结果，或生成过程中断 | 历史、追问、重放、重试均按整条回复的权限集合裁剪 | 1、5、7 |
| 同名房间、跨组织标识、普通问题紧随联系方式查询 | 仅返回可见候选，选定后读取必要字段，普通追问不携带电话或邮箱 | 2、5、7 |
| 账单只读用户、两种生成权限仅有一项、多币种或跨月 | 各操作与原接口同权，缺项和金额按币种与账期正确呈现 | 3、7 |
| 模型发出分片工具参数、重复调用或工具结果写入依赖失败 | 完整参数才执行，调用有界，受保护内容须先标记再发出 | 4、5 |
| 收起再打开仍是同一账号，旧查询或流在权限刷新后返回 | 重新取得可见历史，旧内容不能短暂显示或覆盖新结果 | 6、7 |

下文中服务端相对路径以 `apps/server/src/` 为基准，前端相对路径以 `apps/web/src/` 为基准。命令均从仓库根目录执行。

### Task 1　记录回复权限并保护历史读取

**文件**　修改 `db/schema/ai-chat.ts`、`modules/ai-chat/ai-chat.controller.ts`、`ai-chat.repository.ts`、`chat-generation.repository.ts`（后三个聊天文件均在 `modules/ai-chat/`）。新增同目录 `chat-reply-access.ts` 和测试。更新 `db/ai-chat.integration.test.ts`、`modules/ai-chat/ai-chat.e2e.test.ts`、`test/rental-postgres-corpus.ts` 及本次生成的迁移目录。

**接口**　服务端定义 `ChatReplyAccess`，包含 `requiredPermissions: PermissionKey[]` 和 `containsContact: boolean`。提供权限并集、按当前身份判定可见性、写入生成中消息依赖的方法。HTTP 消息响应继续使用现有 `ChatMessage` 结构。

- [x] 先测旧消息、账户自己的组织会话、超级管理员、缺一项权限和不同消息状态。撤掉账单权限后断言 `expect(message.content).toBe("当前无权查看")`，仍有权的单独合同回复保留原文。
- [x] 在 `chat_messages` 增加非空权限数组和联系方式标记，默认空数组和假。运行 `pnpm --filter @xpense/server db:generate --name ai_chat_reply_access`，核对 SQL 与快照，再更新隔离测试迁移语料的数量、尾项和实际哈希。
- [x] 解析消息归属后，以请求的当前 IAM 上下文裁剪每一页，在服务端移除受限正文。仓储写入依赖时仅更新对应的生成中助手消息，累积权限，联系方式标记只可由假变真。保存正文和终态的路径保留已记录依赖。
- [x] 验证 `pnpm --filter @xpense/server exec vitest run src/modules/ai-chat/chat-reply-access.test.ts src/modules/ai-chat/ai-chat.e2e.test.ts src/db/ai-chat.integration.test.ts`。检查旧消息默认值、重复累积、部分正文和分页首尾。
- [x] 提交 `feat: 按当前权限保护聊天历史回复`。

### Task 2　接入房源、合同及联系方式工具

**文件**　新增 `modules/ai-chat/rental-tool-access.ts`、`rental-property-tools.ts`、`rental-contract-tools.ts` 及对应测试。更新 `modules/rental/rental.module.ts`，按实际依赖导出已有房产、空间、合同服务。接线在 Task 5 完成。

**接口**　每个现有操作对应一个窄工具，名称为 `list_properties`、`get_property`、`search_spaces`、`list_contracts`、`get_contract`、`get_contract_contacts`、`check_availability`。每项声明名称、描述、输入 schema、权限键、执行函数。调用入口接收服务端的认证身份、当前聊天空间与用户原话，输出已筛选的业务数据及 `ChatReplyAccess`。发现工具和执行工具共用同一份声明。测试把声明与对应控制器上的权限元数据逐项比对。

- [x] 先测设计表中前五项能力。覆盖给定合同号直接查合同、同一房产重名、跨组织标识、会话失效与缺少某一步权限。用函数调用计数断言未通过权限校验时不触发业务读取。
- [x] 分别绑定房产 list/detail、空间 search、合同 list/detail/checkAvailability。严格解析业务参数，以新解析的组织身份调用现有 service。房号缺少房产且有多个匹配时返回分页的路径候选，以选定房间和日期区间检查可用性。按组织日历将相对日期转为明确起止日，覆盖组织本地日期与 UTC 跨月的用例。
- [x] 普通合同返回字段采用允许清单。联系方式工具只取用户指明合同及承租方的电话或邮箱。根据用户原话判定明确的联系方式请求，处理「不要电话，只问到期日」等否定表达。单纯选房的后续回复只可延续上一轮尚待消歧的明确请求，且须匹配服务端给出的候选。证据不足时请用户说明。测试包含联系方式的房名、备注或模型自报意图均不能开放该工具。
- [x] 验证 `pnpm --filter @xpense/server exec vitest run src/modules/ai-chat/rental-tool-access.test.ts src/modules/ai-chat/rental-property-tools.test.ts src/modules/ai-chat/rental-contract-tools.test.ts src/modules/rental/rental.controllers.test.ts`，核对普通结果中电话、邮箱和身份资料字段均缺席。
- [x] 提交 `feat: 接入受权限控制的房源与合同查询`。

### Task 3　接入账单查询及两类预览

**文件**　新增 `modules/ai-chat/rental-bill-tools.ts` 及测试。修改 `modules/rental/rental.module.ts`、`modules/rental/period-bills.service.ts` 及相关服务测试。复用 `BillsReadService`、`BillsService` 和 `PeriodBillsService`。

**接口**　将 `list_bills`、`get_bill`、`preview_deposits`、`get_period_bill_context`、`preview_period_bill` 注册到 Task 2 的声明。周期预览需要币种，目前公共预览结果有金额与明细，缺少币种字段。租赁服务从同一业务快照的 `source.context.currencyCode` 取得币种，供聊天投影使用，现有 HTTP 输出保持兼容。

- [x] 先测账单只读身份与两种生成授权的组合。逐一去掉三项前置权限之一，断言对应预览未执行。测试账单查询在已知账单 ID 时仅要求 `rental_bills:read`。
- [x] 查询投影保留范围、分页和服务端完整筛选汇总。按币种返回待收金额，以整数最小单位或现有金额格式化函数表示。押金只传 `scope: "deposits"`，区分已有和预计新增，保留到期日缺项与翻页版本。
- [x] 周期工具先读取候选账期，分别解析「下一期」及指定月份。使用业务服务算出的区间、币种、费用明细和缺失读数。多个候选时请用户选定，输入变化后重新预览。模型传入生成、作废、结算方法或无关金额字段均被拒绝。
- [x] 验证 `pnpm --filter @xpense/server exec vitest run src/modules/ai-chat/rental-bill-tools.test.ts src/modules/rental/rental-billing.e2e.test.ts src/modules/rental/rental-period-billing.e2e.test.ts`。断言跨币种分别汇总，缺项时不将部分金额表述为最终应收，预览与查询均产生零条租赁写入。
- [x] 提交 `feat: 接入账单查询与押金和周期账单预览`。

### Task 4　让模型完成有界的工具调用往返

**文件**　修改 `modules/ai-chat/chat-model.ts` 和 `chat-model.test.ts`。将工具往返实现在同目录 `chat-model-tools.ts`，覆盖分片与终止条件。

**接口**　保留现有 `stream(messages, signal)` 文本路径。增加组织会话使用的工具调用入口，传入本轮可见的工具说明及服务端执行回调。工具参数、调用 ID、结果由适配器与执行端处理，浏览器仍接收 `start/delta/end`。

- [x] 用模拟上游返回拆成多片的工具参数、同轮两个调用及最终文字。断言每个完整调用仅执行一次，回传结果对应原来的调用 ID，参数和原始结果不出现在浏览器文本中。
- [x] 用现有 LangChain 包绑定工具，按调用索引组装分片。参数完整、名称有效、ID 唯一才交给执行端。按返回顺序处理同轮多个调用，禁止并发绕过依赖更新。无效分片、重复调用标识或不支持工具的上游走可理解的失败路径。[LangChain 工具调用](https://docs.langchain.com/oss/javascript/langchain/models#tool-calling)
- [x] 延续本轮 120 秒时限与断连取消。初始内部预算为每条用户消息最多 12 次工具执行。分页和工具结果按业务条目截取，显式标记还有更多数据，保留金额汇总和缺项。达到预算时结束工具阶段，说明已查范围。验证中断后零次新增业务调用，部分文本遵循现有状态语义。
- [x] 验证 `pnpm --filter @xpense/server exec vitest run src/modules/ai-chat/chat-model.test.ts src/modules/ai-chat/chat-model-tools.test.ts src/modules/ai-chat/chat-disconnect.integration.test.ts`。普通文本流保持逐段输出。
- [x] 提交 `feat: 支持聊天模型流式调用业务工具`。

### Task 5　串联执行鉴权、权限继承和请求重放

**文件**　修改 `modules/ai-chat/ai-chat.module.ts`、`chat-stream.controller.ts`、`chat-generation.service.ts`、`chat-generation.repository.ts` 及生成测试。新增同目录 `rental-chat-tools.service.ts` 组合工具和调用身份。依赖 Task 1–4。

**接口**　生成入口接收经过认证的 `SessionAuthContext`，从中构造 `ChatOwner` 与 IAM 可重新解析的会话标识。租赁工具服务为组织会话列出可用工具，按名称和输入执行。普通空间继续走现有模型文本入口。

- [x] 先测回复引用历史及多个工具结果的权限并集。只计算真正送入模型的历史问答，先按可见性与联系方式规则筛选，再按原有完整问答和 32 KiB 规则裁剪。手动重试沿用原用户问题。普通追问跳过联系方式回复，明确追问联系方式时重新取得业务数据。
- [x] 在模型使用某项业务结果前，成功保存其权限依赖及联系方式标记。任何依赖持久化失败均中止该轮。每次工具执行及提交带有业务上下文的下一次模型请求前，经 IAM 重新校验会话、组织和累积权限。中途撤权时结束旧上下文，阻止其继续生成。模型 I/O 在数据库事务外进行。
- [x] 为同一 `clientRequestId` 的重放使用 Task 1 可见性判定，再决定输出原文或「当前无权查看」。断言重放没有再次调用工具。组织业务结果不足时可以回答已取得的部分，并说明权限或缺项。沿用现有日志上下文，禁止记录工具原文与联系方式。
- [x] 验证 `pnpm --filter @xpense/server exec vitest run src/modules/ai-chat/chat-generation.service.test.ts src/modules/ai-chat/ai-chat-stream.integration.test.ts src/modules/ai-chat/chat-space.test.ts`。断言元数据落库早于首段受保护文字，旧权限下的总结、部分回复和重试均经过覆盖。
- [x] 提交 `feat: 按组织权限执行租赁工具并保护聊天重放`。

### Task 6　复用 shadcn/ui 展示重新鉴权后的会话

**文件**　修改 `features/ai-chat/chat-panel.tsx`、`chat-thread.tsx`、`chat-streams.ts` 及同目录 `chat-panel.test.tsx`、`chat-streams.test.ts`。沿用 `chat-launcher.tsx` 现有的 `visible` 入口和身份切换机制。

**组件选型**　shadcn/ui 官方 Chat 由 Message Scroller、Message、Bubble 和 Input Group 组合。仓库的 `ChatThread`、`ChatMessageBubble` 与 `ChatComposer` 已使用这些组件。回复和「当前无权查看」用现有气泡，刷新等待和失败分别复用 `Spinner`、`Alert`。已有组件可以覆盖全部状态。[官方 Chat](https://ui.shadcn.com/docs/ai-elements/base/chat) · [官方 Spinner](https://ui.shadcn.com/docs/components/base/spinner) · [官方 Alert](https://ui.shadcn.com/docs/components/base/alert)

- [x] 先写回归用例。先载入可见金额，收起面板，再撤权并延迟返回第二次历史响应。断言从重开第一帧到响应完成，旧金额始终不在 DOM 中。覆盖验证失败、切换会话、历史翻页及旧流迟到。
- [x] 由 `ChatPanel` 把可见状态传给既有线程。组织会话每次重开或回到旧线程时以本次可见周期的新响应为准，等待期间只显示既有加载态，失败允许重试。终态流解除与已结束回复的显示关联，迟到响应按会话、身份和当前可见周期丢弃。继续支持收起时后台生成与停止操作。
- [x] 验证 `pnpm --filter @xpense/web exec vitest run src/features/ai-chat/chat-panel.test.tsx src/features/ai-chat/chat-streams.test.ts src/components/ui/chat-message.test.tsx src/services/ai-chat-api.test.ts`。检查键盘重开、重试与返回最新消息，确认继续使用已有的消息与输入组件。
- [x] 提交 `fix: 重开租赁会话时按最新权限展示消息`。

### Task 7　验证组织、权限变更及只读财务流程

**文件**　新增 `modules/ai-chat/ai-chat-rental.e2e.test.ts`。复用现有 `test/create-test-app.ts`、租赁 HTTP 测试数据与模拟模型，在真实聊天路由上驱动工具循环。更新本计划的实际验证结果。

- [x] 用两个组织和不同权限的经办人建立场景。在同名房间中完成选定、查到期日、明确查联系方式、查待收、补读数再预览。验证工具入参和模型输入、HTTP 结果、聊天历史，以及业务账单和抄表快照的记录数。
- [x] 同一次会话依次生成账单回复与总结，撤权后读取历史、追问、重放、重试。断言原金额从响应和后续模型输入中消失。覆盖工具间切换组织、超级管理员在个人或平台会话、零工具权限及未知工具请求。
- [x] 运行 `pnpm --filter @xpense/server exec vitest run src/modules/ai-chat`、Task 3 与 Task 6 的测试，以及 `pnpm exec turbo run check build --filter=@xpense/server --filter=@xpense/web`。记录数据库集成用例实际执行数量和现存失败。对照设计的八条验收场景填写结果。
- [x] 提交 `test: 覆盖租赁助手跨组织与撤权回归`。

## 2026-12-06 实施与验收记录

Task 1 至 6 的提交依次为 `80669b2`、`7b8beb1`、`713d7d4`（补测 `ea3259d`）、`bf470f1`、`0648ddb`、`b5e4eec`。最终评审修复见 `ecca1b2`。Task 7 随本记录提交。各项均单独评审。勾选表示已实施并运行所列检查，数据库验证的例外见下方。

Task 5 增加第二份迁移，用可空的内部候选记录保存跨轮消歧所需标识与请求字段。普通追问跳过含联系方式的问答。明确追问只恢复仍可见的候选，再从业务服务取值。Task 6 在已有线程组件隔离每次打开的查询及本地回复，保留后台停止和输入草稿，无需新增 UI 组件或依赖。

### 设计验收场景

| 场景 | 验证结果与边界 |
| --- | --- |
| 同名房间与跨组织标识 | 聊天 HTTP 测试按组织搜索两间 302，拒绝外组织房产，选定前阻止合同与金额查询，按序号选定后才继续。 |
| 仅账单读取 | 核对模型只收到列表和详情工具。未提供的预览和写入请求失败。已知账单 ID 另有工具测试。 |
| 预览组合权限 | 工具测试逐项对照控制器权限，缺少任一前置权限时不执行对应预览。 |
| 联系方式 | HTTP 测试串联普通合同查询、电话、邮箱和可租日期追问。前一轮联系方式不进入下一轮提示。可租区间、否定和消歧另有单测。 |
| 财务只读 | 聊天 HTTP 调用真实财务服务，验证跨组织合同不可见、押金缺到期日、周期缺读数和补齐后重新预览。账单、生成、读数、修订、请求和计数器的前后快照相同。按币种汇总另有工具测试。 |
| 组合权限与撤权 | 真实 IAM 解析测试角色权限。撤权后组合回复和总结均隐藏，单独合同回复可见。重放不调用模型，后续提示不含旧金额。 |
| 部分回复与重试 | 在工具之间撤权，验证中止、部分回复裁剪和按原问题重试。真实断连落库仍需隔离库验证。 |
| 空间和界面隔离 | 超级管理员个人及平台聊天不提供租赁工具。组织变化中止原工具上下文。组件测试覆盖键盘重开、切回、分页、刷新失败、停止和迟到流。 |

### 回归结果

- 服务端聊天、租赁、聊天数据库和迁移语料共 904 项通过，3 项跳过。前端聊天、消息气泡和 API 共 19 项通过。
- Turbo 的服务端和前端类型检查及构建共 5 项成功。本次文件已运行 Biome 和 Git 差异检查。早期账期服务测试文件已有两处非空断言警告。
- 最终评审补充了工具调用之间切换组织、明确改查全组织账单、联系方式陈述与索取混在同一句的回归。联系方式识别依赖中文表达规则，未覆盖的表达可能需要用户进一步说明。

### 验证边界

聊天 HTTP 回归使用合成数据、模拟模型网络和内存聊天存储，部分合同与账单读取使用测试替身。内存聊天存储不能验证 PostgreSQL 的归属过滤或并发约束。未连接真实模型，未做真实浏览器人工验收。未执行数据库迁移。部署前需按顺序应用 `ai_chat_reply_access` 和 `ai_chat_selection`。隔离 PostgreSQL 的消息约束、权限持久化与真实断连三项测试因未获执行 DDL 的授权而跳过，迁移语料及哈希已核对。
