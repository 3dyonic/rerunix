import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogMedia,
  Button,
} from "../src";
import { AlertTriangle } from "lucide-react";
import { Show } from "./samples";

const meta = {
  parameters: { openDs: { component: "alert-dialog", situations: ["destructive-action", "confirm-words"] } },
  title: "Components/Alert dialog",
  component: AlertDialog,
} satisfies Meta<typeof AlertDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {
  render: (args) => (
    <Show component="alert-dialog">
      {(s) => (
        <AlertDialog {...args}>
          <AlertDialogTrigger asChild>
            <Button variant="secondary">{s.confirm?.trigger ?? s.actions.secondary}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{s.confirm?.title ?? s.actions.secondary}</AlertDialogTitle>
            </AlertDialogHeader>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Show>
  ),
};

export const Examples: Story = {
  render: () => (
    <Show component="alert-dialog">
      {(s) => (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="secondary">{s.confirm?.trigger ?? s.actions.secondary}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia>
                <AlertTriangle />
              </AlertDialogMedia>
              <AlertDialogTitle>{s.confirm?.title ?? s.actions.secondary}</AlertDialogTitle>
              <AlertDialogDescription>{s.confirm?.body ?? ""}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{s.confirm?.cancel ?? "Cancel"}</AlertDialogCancel>
              <AlertDialogAction asChild>
                <Button variant={s.confirm?.destroys ? "danger" : "primary"}>
                  {s.confirm?.confirm ?? s.actions.primary}
                </Button>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Show>
  ),
};
