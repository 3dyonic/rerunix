import { Input } from "@ds/input";
import { Button } from "@/components/ui/button";

/**
 * "Paste a GitHub link to a skill or a pack" (Figma 1.1, 1.3, 2.1, 2.2). Phase 1 never changes files,
 * so the field is shown and switched off until adding skills ships.
 */
export function AddSkillField({ note = true }: { note?: boolean }) {
  return (
    <div className="flex flex-col gap-map-x1 w-full">
      <div className="flex gap-tight">
        <Input
          aria-label="GitHub link to a skill or a pack"
          placeholder="Paste a GitHub link to a skill or a pack"
          disabled
          className="flex-1"
        />
        <Button variant="secondary" disabled>
          Add skill
        </Button>
      </div>
      {note && <p className="text-caption rx-muted">It is copied into .claude/skills, so git keeps track of it. Adding skills comes in a later version.</p>}
    </div>
  );
}
