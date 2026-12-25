# 收款单取数与入口核对

## 按收款定位

账单详情 `apps/web/src/features/rental/bills/bill-detail-page.tsx` 内已有 `bill-cash-history.tsx`。收退款记录通过 `apps/web/src/services/rental-finance-api.ts` 请求 `GET /rental-cash/list`，按每页 20 条翻页。账单详情和记录行均须明确定位到一笔收款，禁止默认取首条或最新一条。多笔时按日期、金额和流水区分，翻页可查。退款不出单，撤销后只读已有快照。

`apps/server/src/modules/rental/rental-receipts.controller.ts` 交给 `rental-cash.service.ts` 登记。与 Web 的 `bill-receipt-dialog.tsx` 一致，账期允许正数且不超过余额的部分收款，押金须整额确认。读取由 `rental-cash.controller.ts` 进入同一服务，账单和结算分别校验读取权限。

## 数据映射

以下表定义位于 `apps/server/src/db/schema/`，所有关联均限定当前组织，账单、明细与收款还须核对合同归属。

| 内容 | 来源与约束 |
|---|---|
| 收款 | `rental-cash.ts` 的 rentalCashEntries.id 是全局 UUID 主键。receiptNumber 由登记事务按组织与收款年份分配，历史收款补号，撤销后不回收。kind 为 receipt，occurredOn 为业务日期，revokedAt 非空表示已撤销 |
| 归属 | organizationId、contractId、billId。结算收款仅有 settlementId。门店对应 propertyId，结算收款不在一期打印范围 |
| 应收和实收 | `rental-billing.ts` 的 rentalBills.amountMinor 与 rentalCashEntries.amountMinor 分别取值。按账单 currencyCode 展示，整数最小货币单位，禁止在打印时分摊 |
| 明细 | rentalBillLines 按 sortOrder 排列，取 label、periodStart、periodEnd、amountMinor。押金可无起止日期 |
| 房产和租赁单位 | 按 rentalBills.propertyId 读取房产名称。snapshot.spaces 各空间取完整 spacePath，缺少末级时补 spaceName，多间并列 |
| 人员 | 不打印实际付款人或承租人姓名。模板创建人取创建时的账号用户名，基础模板显示系统 |

## 脱敏对照

以账期应收 3,000.00 元为例，先收 1,000.00 元，后收 2,000.00 元。账单详情累计已收 3,000.00 元，收退款记录有两笔不同 ID。两张单据应收均为 3,000.00 元，本次实收分别为 1,000.00 元、2,000.00 元。

核对现有服务与控制器测试 23 项、账单详情与收款表单及历史组件测试 36 项，均通过。示例用于说明取数，未使用真实客户数据。
