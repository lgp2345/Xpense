# Xpense Web Design System

## 1. 文档定位

本文件定义 WEB 后台界面的设计规范，是组件外观、布局与体验调整的唯一依据。
它以 shadcn/ui New York 风格与 Slate 色板为基础，服务于个人记账后台的高频查询、录入、筛选和配置场景。
实现与规范冲突时，先修正实现；规范需要演进时，先更新本文件再改代码。

## 2. 设计基调

- 信息密度高、扫描与录入效率优先，不做营销页式表达。
- 不使用冷雾色板、玻璃拟态、大面积渐变或装饰性背景。
- 每个可见控件都必须真实可用：没有行为的按钮、标签页和链接一律不渲染。
- 键盘可达与可见焦点是硬性要求，不因美观牺牲可访问性。

## 3. 主题与设计 Token

- 主题支持 light / dark / system（跟随系统），全部 Token 定义在 `src/styles/theme.css`。
- 基底采用 shadcn New York 风格与 Slate 色板（oklch）。
- 统一圆角 Token：基础半径 `--radius: 0.625rem`，组件按 shadcn 层级使用 radius-sm / md / lg / xl。
  不再使用 16px / 24px / 32px 等固定超大圆角规则。
- 语义色 Token：background、foreground、card、popover、primary、secondary、muted、accent、
  destructive、border、input、ring，以及 sidebar 系列和 chart-1..5。
- 数据可视化只使用 chart Token（`--chart-1..5`）或语义色，不直接引用旧的业务色名。
- 状态表达使用语义色：成功/收入、支出、警告、错误各自有明确 Token，不做含糊的混色。

## 4. 字体与排版

- 字体优先使用 `--font-inter` / `--font-manrope` Token，中文回退 PingFang SC、
  Microsoft YaHei、Noto Sans SC 与系统 sans-serif；不引入 Urbanist。
- 金额、统计与表格数字使用 `tabular-nums`，保证数字对齐。
- 字号层级：页面标题 text-2xl 加粗；卡片标题 text-sm / text-base 且 font-medium / font-semibold；
  正文 text-sm；辅助说明 text-xs 且 text-muted-foreground。
- 行高保持可读性，长文本不截断隐藏关键信息（表格单元格可 truncate + title）。

## 5. 布局

- 后台框架：桌面为可折叠侧栏 + 顶部栏 + 内容区；移动端侧栏收进 Sheet。
- 内容区统一留白节奏（p-4 / sm:p-6 / lg:p-8），卡片之间 gap-4。
- 登录页：桌面（lg 及以上）左侧产品展示、右侧表单，两栏按
  `minmax(0, 1.15fr) minmax(26rem, 0.85fr)` 划分；移动端只显示表单。
- 表格页统一为 筛选区 + 表格 + 分页；筛选条件可从 URL search 参数恢复。

## 6. 组件规范

- 组件基于 shadcn/ui（New York）与 Base UI 原语，样式值统一读取 `theme.css` Token。
- 图标统一使用 lucide-react，不引入 Phosphor 等其他图标库。
- 基础控件统一使用项目内的 shadcn/ui 组件。业务场景有现成组合时必须复用，查找顺序及例外见同目录 `AGENTS.md`。
- 新引入的组件必须保持 New York 风格、Slate 基底、主题 Token 与可访问性要求。涉及新增依赖、其他 UI 原语或样式框架时须先确认。
- 表单统一 TanStack Form + Zod schema 校验，错误提示就近显示在字段下方。

### 控件选型

| 场景或原生写法 | 项目组件 |
| --- | --- |
| 操作按钮 `<button>` | `Button`，禁用原因配合 `Tooltip` |
| 普通输入 `<input>`、多行输入 `<textarea>` | `Input`、`Textarea` |
| 数字、金额 `<input type="number">` | 复用已有数字或金额输入实现，缺少专用组件时用 `Input` 并遵守金额精度规则 |
| 复选框、单选按钮 `<input type="checkbox">`、`<input type="radio">` | `Checkbox`、`RadioGroup` 与 `RadioGroupItem` |
| 下拉选择 `<select>`、`<option>` | 单选用 `Select` 系列，多选用 `@/components/ui/multi-select` 默认导出的 `MultipleSelector` |
| 单日、日期范围 | `DatePickerInput`、`DateRangePicker`，不得以 `<input type="date">` 或 `<Input type="date">` 替代 |
| 字段标签 `<label>` | `Label` 或 `FieldLabel` |
| 数据表格 `<table>` 及其子元素 | `Table` 系列，按需组合 `DataTableColumnHeader`、`DataTableToolbar` |
| 普通弹窗、删除确认、侧滑抽屉 | 分别用 `Dialog`、`AlertDialog`、`Sheet`，不直接使用 `<dialog>` |
| 展开与收起 `<details>`、`<summary>` | `Collapsible`、`CollapsibleTrigger`、`CollapsibleContent` |
| 进度条 `<progress>`、视觉分隔线 `<hr>` | `Progress`（按需引入）、`Separator` |

### 业务组合

- 列表查询复用 `FilterPanel` 和 `useListSearch`。分页按现有数据源使用 `Pagination` 或绑定表格实例的 `DataTablePagination`。
- 日期选择器使用输入框和日历弹层，显示与搜索参数均为 `yyyy-MM-dd`。支持键盘输入，非法输入不生效，失焦还原。
- 聊天消息复用 `ChatMessageBubble`，消息列表滚动复用 `MessageScroller` 系列。

## 7. 状态与可访问性

- 页面与列表必须覆盖加载、空、成功、错误、确认五种状态，反馈文案可理解且不泄露敏感信息。
- 复用或替换控件时保留字段标签与错误提示的关联、键盘操作、焦点管理和禁用行为。切换控件后核对默认值、清空值及表单实际提交值。
- 焦点可见：所有可交互元素使用 focus-visible ring（ring-ring/50 + border-ring）。
- 键盘导航：Tab 顺序符合阅读顺序，弹层/对话框支持 Esc 关闭；命令面板支持 Cmd/Ctrl+K。
- 对比度：正文至少 4.5:1；禁用控件 opacity-50 + cursor 默认，不承担唯一信息表达。
- 动效克制并尊重 `prefers-reduced-motion`。

### 禁用按钮与原因提示

- 按钮保留可见但处于禁用状态时，必须通过 Tooltip 说明当前无法操作的原因，不能只降低透明度。
- 提示文案应简短、具体，说明限制条件；存在可行的解除方式时一并告知，避免仅写“不可用”或“操作受限”。
- Tooltip 在鼠标悬停和键盘聚焦时均可显示，并支持 Esc 关闭；禁用原因通过 `aria-describedby` 关联按钮，供屏幕阅读器读取。
- 复用现有 Button 和 Tooltip，直接以 Button 作为提示触发器；禁用按钮保持可聚焦，鼠标点击、Enter 和空格均不得触发业务操作或打开操作弹窗。
- 同一操作在可用与禁用状态下保持相同的尺寸、内边距和布局；禁用状态只改变状态表现，不因提示容器或分支使用不同的尺寸参数。

## 8. 响应式

- 桌面（lg+）：完整侧栏、多列表格、图表并排。
- 平板（md）：侧栏折叠为图标；表格保持可用。
- 移动（<md）：侧栏为 Sheet；表格允许横向滚动或降级；输入控件 16px 字号防缩放。
- 页面文本不得遮挡、溢出或依赖视口宽度缩放。

## 9. 禁止模式

- 在业务层直接使用第 6 节列出的原生控件，或用自定义样式、通用输入类型、重复封装绕过已有组件。允许的例外以同目录 `AGENTS.md` 为准。
- 冷雾色板、玻璃拟态、Urbanist 字体、Phosphor 图标、16/24/32px 固定超大圆角。
- 营销式 hero、大面积装饰背景、低信息密度卡片堆叠。
- 无行为的死控件（下载/报表/通知等无动作按钮）。
- 未经确认引入新的第三方 UI 库或样式框架。

## 10. 页面设计检查清单

- 已核对第 6 节，复用现有业务组合与基础组件，未重复实现相同交互。
- 已检查原生控件、日期等特殊输入类型及直接使用的 Base UI 原语，保留的例外有明确用途和依据。
- 深色/浅色/跟随系统三种主题下均无对比度与溢出问题。
- 登录页桌面两栏、移动端单栏，表单可完成登录闭环。
- 侧栏桌面可折叠、移动端 Sheet 可用，导航按权限过滤。
- 仪表盘标签页、图表与固定数据可交互且无死控件。
- 成员、角色、会话、审计各流程覆盖加载/空/成功/错误/确认状态。
- 当前会话吊销后回到登录页；键盘焦点可见；文本无溢出。
- 可见的禁用按钮具有原因 Tooltip，悬停与键盘聚焦均可查看，且尺寸与可用状态一致。
