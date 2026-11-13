import type { PageResult } from "./pagination.js";

export const PERSONAL_CATEGORIES = [
  { key: "salary", label: "工资", kind: "income" },
  { key: "bonus", label: "奖金", kind: "income" },
  { key: "other-income", label: "其他收入", kind: "income" },
  { key: "food", label: "餐饮", kind: "expense" },
  { key: "transport", label: "交通", kind: "expense" },
  { key: "shopping", label: "购物", kind: "expense" },
  { key: "housing", label: "居住", kind: "expense" },
  { key: "health", label: "医疗", kind: "expense" },
  { key: "education", label: "学习", kind: "expense" },
  { key: "entertainment", label: "娱乐", kind: "expense" },
  { key: "other-expense", label: "其他支出", kind: "expense" },
] as const;
export type PersonalCategoryKey = (typeof PERSONAL_CATEGORIES)[number]["key"];
export type PersonalEntryKind = "income" | "expense" | "refund";
export type PersonalEntryFields = { amountMinor: number; occurredOn: string; note?: string | null };
export type PersonalEntryInput = PersonalEntryFields &
  (
    | { kind: "income" | "expense"; categoryKey: PersonalCategoryKey }
    | { kind: "refund"; originalEntryId: string }
  );
export type UpdatePersonalEntryInput = PersonalEntryFields & { id: string } & (
    | { kind: "income" | "expense"; categoryKey: PersonalCategoryKey }
    | { kind: "refund" }
  );
export type PersonalEntry = {
  id: string;
  kind: PersonalEntryKind;
  amountMinor: number;
  currencyCode: "CNY";
  categoryKey: PersonalCategoryKey;
  occurredOn: string;
  note: string | null;
  originalEntryId: string | null;
  refundedMinor: number | null;
  refundableMinor: number | null;
  createdAt: string;
  updatedAt: string;
};
export type DeletePersonalEntryInput = { id: string };
export type PersonalEntryListQuery = {
  id?: string;
  dateFrom?: string;
  dateTo?: string;
  kind?: PersonalEntryKind;
  categoryKey?: PersonalCategoryKey;
  originalEntryId?: string;
  page?: number;
  pageSize?: number;
};
export type PersonalEntryListResponse = PageResult<PersonalEntry>;
export type PersonalMonthQuery = { month: string };
export type PersonalMonthlySummary = {
  month: string;
  currencyCode: "CNY";
  incomeMinor: number;
  expenseMinor: number;
  refundMinor: number;
  netExpenseMinor: number;
  netMinor: number;
  expenseByCategory: Array<{
    categoryKey: PersonalCategoryKey;
    amountMinor: number;
    refundMinor: number;
    netExpenseMinor: number;
  }>;
};
