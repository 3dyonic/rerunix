import type { Meta, StoryObj } from "@storybook/react-vite";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent, Button } from "../src";
import { InboxIcon } from "lucide-react";
import { Show } from "./samples";

const meta = {
  parameters: { openDs: { component: "empty", situations: ["empty-words"] } },
  title: "Components/Empty",
  component: Empty,
} satisfies Meta<typeof Empty>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: (args) => (
    <Empty {...args}>
      <EmptyHeader>
        <EmptyTitle>Nothing here yet</EmptyTitle>
      </EmptyHeader>
    </Empty>
  ),
};

export const Examples: Story = {
  render: () => (
    <Show component="empty">
      {(s) => (
        <Empty className="max-w-lg border border-dashed border-[var(--color-border-strong)]">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>{s.messages?.neutral ?? s.screen}</EmptyTitle>
            <EmptyDescription>{s.field.hint}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button>{s.actions.primary}</Button>
          </EmptyContent>
        </Empty>
      )}
    </Show>
  ),
};
