import { fireEvent, render, screen } from "@testing-library/react";
import { fieldsFor, standardTemplates } from "@xpense/shared";
import { expect, it, vi } from "vitest";
import { SceneChangeDialog } from "./scene-change-dialog";
import { TemplateSettings } from "./template-settings";
import type { DesignSession } from "./use-design-session";

it("仅新增无法启用、设默认或排序，取消场景不改稿", () => {
  const draft = standardTemplates()[0]?.draft;
  if (!draft) throw Error("缺少样单");
  const change = vi.fn();
  const props = {
    session: {
      draft: { ...draft, enabled: false, isDefault: false },
      change,
      rights: { update: false },
    } as unknown as DesignSession,
    fields: fieldsFor(draft.sceneCode),
    issues: [],
  };
  const view = render(<TemplateSettings {...props} />);
  for (const name of ["启用", "设为默认"])
    expect(screen.getByRole("checkbox", { name })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByLabelText("排序")).toBeDisabled();
  const cancel = vi.fn();
  view.rerender(<SceneChangeDialog {...props} sceneCode="rental.bill.deposit" close={cancel} />);
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  expect(change).not.toHaveBeenCalled();
  expect(cancel).toHaveBeenCalled();
});
