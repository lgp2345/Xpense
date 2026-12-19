# apps/web/AGENTS.md

## 范围与技能

- 本文件适用于 WEB 后台，继承根目录 `AGENTS.md`；遵守同目录 `ARCHITECTURE.md` 的路由、状态、组件、样式和 API 边界。
- 编写、评审或重构 React 组件、页面、hook、状态或请求代码时，使用 `$vercel-react-best-practices`；通用性能实践由技能提供。
- 项目采用 Vite SPA，不直接套用 Next.js、RSC、Server Actions 或服务端缓存规则；技术版本以架构文档及实际依赖为准。

## 实现约束

- 使用新的 JSX Transform、TypeScript props 和 ES 默认参数；不使用 `ReactDOM.render`、`ReactDOM.hydrate`、`findDOMNode`、string refs、`propTypes` 或函数组件 `defaultProps`。
- API 请求、鉴权和错误解析遵循架构文档的服务层边界，不因并行请求或性能优化移入组件。
- 默认从具体模块导入，不为便利新增大范围 barrel 导出；可选重型功能按交互时机懒加载。
- 新增依赖、修改构建配置或引入跨路由拆包方案须有明确授权；沿用现有方式的局部 `import()` 无需额外确认。
- 性能优化不得改变业务语义、可访问性或测试覆盖；按优化目标报告检查结果与未验证风险，不机械添加记忆化、虚拟化等复杂度。

## 组件复用与原生控件限制

开发、重构和评审 UI 时，先查同类页面的用法和组件实际导出，再按以下顺序选型。已有组件或组合满足需求时必须复用，不能照搬旧代码中的原生控件。

1. 查找 `src/components` 中的业务公共组件及配套 hook。
2. 查找 `src/components/ui` 中的 shadcn/ui 基础组件及其组合。
3. 本地实现不足时，查找 shadcn/ui 官方组件及官方组合。
4. 官方方案仍不满足时，可参考 [shadcn Studio](https://shadcnstudio.com/components) 中基于 Base UI 的实现，按项目规范适配。
5. 以上方案都不满足时，说明缺少的能力和拟采用的特殊实现，确认后再实现。新增依赖、修改锁文件等仍按根目录授权规则执行。

业务代码（含公共业务组件）必须按 `DESIGN.md` 第 6 节选用控件。禁止直接使用表中对应的原生控件、通过通用组件透传原生类型绕过专用控件，或用 Tailwind 模拟已有组件。以下情况例外：

- `src/components/ui` 内基础组件的底层实现、测试文件及测试 Mock 可使用原生元素。
- 可保留 `<input type="hidden">` 和仅用于表单提交、不向用户提供交互入口的隐藏提交按钮。
- `div`、`span`、`section`、`form`、`fieldset` 等可用于布局和语义分组，不得借此模拟交互控件。
- 经确认的特殊交互可使用必要的原生元素或直接组合 Base UI 原语，交付时注明位置和原因。

交付前逐项对照 `DESIGN.md` 第 6、10 节检查本次改动，核对原生标签、输入类型、直接引用的原语和重复实现。若 `apps/web/package.json` 已定义 `check:ui`，必须运行 `pnpm --filter @xpense/web check:ui` 并核对报告。脚本尚未提供时手工检查差异，说明检查方式、结果和适用的例外。

## UI 与交互

- 外观、布局、组件库、图标、Token 和响应式规范统一遵守 `DESIGN.md`；样式组织遵循 `ARCHITECTURE.md`，不在本文件重复维护具体值。
- 新增 UI 库或样式框架须先确认；已有授权覆盖时直接执行。
- 面向最终用户的删除、批量和不可逆操作须有明确二次确认。
- 交互调整按 `DESIGN.md` 检查加载、空、成功、错误和确认状态，反馈可理解且不暴露敏感信息。
- 涉及响应式布局时验证桌面和移动端的主要查询、录入流程，检查文字溢出、控件可操作性及键盘可达性。

## 测试要求

- 新增或实质改变交互、状态或业务行为的页面、store、service、hook 须有对应测试；静态文案和样式按风险验证。
- 关键表单覆盖成功、失败和校验错误；路由参数与 search 参数解析、分类统计逻辑须有测试，金额和日期规则遵循根规范。
- 组件测试优先使用 Testing Library，验证用户行为而非实现细节，不使用 `react-test-renderer/shallow`。
