# 收款单打印验收记录

## 2026-12-25 软件验证

浏览器使用 pdfme 6.2.8 和 Noto Sans SC 简体中文常规字重生成临时 PDF。逐页解码为 PNG，确认写入快照后将同一组页图交给浏览器打印。数据库不保存 PDF。开发库已执行两段迁移，共 42 条迁移记录，历史收款漏号及退款误编号均为 0。

| 验证方式 | 结果 |
|---|---|
| `pnpm --filter @xpense/server db:migrate` | 本地开发库迁移成功，已核对 6 项权限 |
| `pnpm --filter @xpense/server exec dotenv -e ../../.env -- env RENTAL_FINANCE_TEST_DDL_APPROVED=isolated-schema vitest run src/modules/print` | 18 项通过。覆盖历史补号、跨年重置、撤销不回收、并发取号、两个连接仅出一单、更名和停用后原样补打 |
| 非管理员权限组合，使用隔离库测试数据 | 组织编辑者不能启用模板，发布者可以启用。房产经办人可读取本房产样例、确认及补打。只读角色可查看历史，不能调用真实样例或补打 |
| `pnpm --filter @xpense/shared test` | 81 项通过 |
| `pnpm --filter @xpense/web test src/features/print src/features/rental/bills src/router.test.tsx src/services/rental-finance-api.test.ts` | 189 项通过。含实际 PDF 页数、联单宽高、58 和 80 mm 卷纸高度、内容变化重核及并发快照键序变化。打印窗口使用测试替身 |
| `pnpm --filter @xpense/shared check、pnpm --filter @xpense/server check、pnpm --filter @xpense/web check`（各包分别执行） | 三个包类型检查通过 |
| `pnpm --filter @xpense/web check:ui`、`pnpm --filter @xpense/web build` | 289 个文件无组件规范错误。构建通过，存在大分块和 clawpdf 的 Node 模块浏览器兼容警告 |
| macOS 无头 Chrome，本地构建的独立样例 | Designer 成功挂载，回读 8 个绑定字段。15 项明细生成并解码 2 页联单。未操作真实账单 |
| `pnpm --filter @xpense/server test` | 1756 项通过，69 项跳过，10 项失败。使用 0cbe0e5 基线复跑相同 6 个文件，复现相同 10 项历史迁移快照失败 |

## 门店账号联调（待验）

- [ ] 使用组织编辑者、发布者、房产经办人及只读账号，分别核对发布权限、房产继承、真实样例与补打。只有已启用且已发布的模板可以选用。
- [ ] 打开 /print/templates，选择组织范围，启用基础模板。进入有两笔收款的账单，从收退款记录标题区和对应流水行分别查看同一笔收款，核对流水号及快照一致。更换房产名称并停用模板后再补打，旧单内容保持不变。

## 241 × 140 mm 实物联单（待验）

macOS 执行 `lpstat -p -d` 返回未添加打印目的位置、无系统默认打印机。下列各项均未实测。

| 检查项 | 验收方法 | 结果 |
|---|---|---|
| 打印环境 | 记录浏览器、操作系统、字体、打印机型号、驱动版本和实际联数 | 待验 |
| 纸型 | 241 × 140 mm，100% 缩放，关闭页眉页脚，检查驱动边距，份数为 1 | 待验 |
| 单页 | 两项明细，核对首末行、租赁单位、本期应收和本次实收 | 待验 |
| 续页 | 至少 15 项明细，核对重复表头、跨月日期、末页合计、签收栏及各联对齐 | 待验 |
| 补打 | 取消首次打印后从另一入口补打，核对预览页数、金额与纸面一致 | 待验 |

设备验收时用空白复写联单纸，一次送纸覆盖全部联次。实际差异按页记录，未取得样张前保留待验状态。
