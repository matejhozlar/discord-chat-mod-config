// @vitest-environment jsdom
import { useState, type ReactElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { MergedNode } from "@/lib/model-types";
import { leafSchema } from "@/lib/build-zod";
import { nodeByPath } from "@/lib/schema-model";
import { OptionField } from "@/components/option-field";
import { testModel } from "@/lib/__tests__/test-model";

const model = testModel();
const node = nodeByPath(
  model.files.common.nodes,
  "discordChatStyle.discordPlayerMessageStyle",
) as MergedNode;

/** Wires the widget to the same zod pipeline the builder uses. */
function Harness({ initial }: { initial: string }): ReactElement {
  const [value, setValue] = useState(initial);
  const result = leafSchema(node).safeParse(value);
  const errors = result.success
    ? []
    : result.error.issues.map((issue) => issue.message);
  return (
    <OptionField
      node={node}
      value={value}
      errors={errors}
      onChange={(next): void => setValue(next as string)}
    />
  );
}

function textarea(): HTMLTextAreaElement {
  return screen.getByLabelText(node.label) as HTMLTextAreaElement;
}

afterEach(cleanup);

describe("JsonStyleWidget", () => {
  it("renders the value in an editable textarea", () => {
    render(<Harness initial={String(node.default)} />);
    expect(textarea().value).toBe(node.default);
    fireEvent.change(textarea(), { target: { value: '{"content":"hi"}' } });
    expect(textarea().value).toBe('{"content":"hi"}');
  });

  it("shows an inline error for malformed JSON and clears it on fix", () => {
    render(<Harness initial="" />);
    fireEvent.change(textarea(), { target: { value: "{oops" } });
    expect(screen.getByText("Must be valid JSON")).toBeDefined();

    fireEvent.change(textarea(), { target: { value: '{"content":"ok"}' } });
    expect(screen.queryByText("Must be valid JSON")).toBeNull();
  });

  it("flags JSON without a content or embed key", () => {
    render(<Harness initial="" />);
    fireEvent.change(textarea(), { target: { value: '{"other":1}' } });
    expect(
      screen.getByText('Must contain a "content" or "embed" key'),
    ).toBeDefined();
  });

  it("treats blank as valid (mod default applies)", () => {
    render(<Harness initial="" />);
    expect(screen.queryByText(/Must be/)).toBeNull();
    expect(textarea().getAttribute("aria-invalid")).toBeNull();
  });

  it("pretty-prints and minifies only when the JSON is valid", () => {
    render(<Harness initial='{"content":"hi"}' />);
    const format = screen.getByRole("button", { name: /format/i });
    const minify = screen.getByRole("button", { name: /minify/i });

    fireEvent.click(format);
    expect(textarea().value).toBe('{\n    "content": "hi"\n}');

    fireEvent.click(minify);
    expect(textarea().value).toBe('{"content":"hi"}');

    fireEvent.change(textarea(), { target: { value: "{broken" } });
    expect((format as HTMLButtonElement).disabled).toBe(true);
    expect((minify as HTMLButtonElement).disabled).toBe(true);
  });
});
