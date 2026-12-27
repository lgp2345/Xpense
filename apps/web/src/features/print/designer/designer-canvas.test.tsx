import { render, waitFor } from "@testing-library/react";
import { standardTemplates } from "@xpense/shared";
import { createRef, StrictMode } from "react";
import { expect, it, vi } from "vitest";
import { DesignerCanvas } from "./designer-canvas";
import type { DesignerHandle } from "./designer-loader";
import type { DesignSession } from "./use-design-session";

const { mount } = vi.hoisted(() => ({
  mount: vi.fn(({ template }) => ({
    destroy: vi.fn(),
    onChangeTemplate: vi.fn(),
    onSaveTemplate: vi.fn(),
    getTemplate: () => template,
    updateTemplate: vi.fn(),
  })),
}));
vi.mock("./browser-runtime", () => ({ loadDesigner: async () => mount }));
it("StrictMode 下切换模板与卸载各销毁一次，读取当前模板", async () => {
  const ref = createRef<DesignerHandle>();
  const view = (i: number) => (
    <StrictMode>
      <DesignerCanvas
        ref={ref}
        session={
          {
            draft: standardTemplates()[i]?.draft,
            revision: i + 1,
            change: vi.fn(),
          } as unknown as DesignSession
        }
        onSave={vi.fn()}
      />
    </StrictMode>
  );
  const component = render(view(0));
  await waitFor(() => expect(ref.current?.getDraft().name).toBe("标准账单收款单"));
  component.rerender(view(1));
  await waitFor(() =>
    expect(ref.current?.getDraft().template).toEqual(standardTemplates()[1]?.draft.template),
  );
  component.unmount();
  expect(mount).toHaveBeenCalledTimes(2);
  for (const { value } of mount.mock.results) expect(value.destroy).toHaveBeenCalledTimes(1);
});
