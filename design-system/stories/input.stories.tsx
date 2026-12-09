import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input, Label } from "../src";
import { Show, toneOf } from "./samples";

const meta = {
  parameters: { openDs: { component: "input", situations: ["field-label", "error-message", "keyboard-focus"] } },
  title: "Components/Input",
  component: Input,
} satisfies Meta<typeof Input>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = { args: { placeholder: "Type here", disabled: false } };

export const Examples: Story = {
  render: () => (
    <Show component="input">
      {(s) => (
        <div className="grid max-w-sm gap-[var(--space-gap-tight)]">
          <Label htmlFor="field">{s.field.label}</Label>
          <p className="text-[var(--color-text-secondary)]">{s.field.hint}</p>
          <Input id="field" placeholder={s.field.placeholder || undefined} />
          <Label htmlFor="field-bad">{s.field.label}</Label>
          <Input id="field-bad" aria-invalid aria-describedby="field-error" defaultValue={s.field.invalid} />
          <p id="field-error" className="text-[var(--color-status-danger)]">
            {s.field.error}
          </p>
        </div>
      )}
    </Show>
  ),
};
