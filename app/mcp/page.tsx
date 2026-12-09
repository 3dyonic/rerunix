import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Section } from "@/components/parts";
import { MCP_TOOLS, mcpConfig } from "@/src/mcp/tools";
import { MCP_PROMPTS, slashCommand } from "@/src/mcp/prompts";
import { CopyButton } from "@/components/common/CopyButton";
import { getSnapshot } from "@/lib/server";

export const metadata: Metadata = { title: "Local MCP" };

export default async function McpPage() {
  const snap = await getSnapshot();
  // Examples from the data on screen: the job most skills claim, and one skill that claims it.
  // Before a scan there is nothing real to show, so the argument stays a placeholder.
  const job = [...snap.jobs].sort((a, b) => b.claims.length - a.claims.length)[0];
  const skill = job?.claims[0]?.skillId ?? snap.skills[0]?.id;
  const example = { job: job?.id ?? "<job>", skill: skill ?? "<skill>" };
  const prompts = MCP_PROMPTS.map((p) => ({ ...p, command: [slashCommand(p), p.arg ? example[p.arg.name] : ""].filter(Boolean).join(" ") }));
  const from = snap.sample
    ? "The ones that ask for a job or skill show an example from the sample data."
    : job || skill
      ? "The ones that ask for a job or skill show an example from this repo."
      : "Scan the repo to fill in a job or skill from it; until then, replace <job> or <skill> with your own.";
  return (
    <>
      <PageHeader
        eyebrow="Local MCP"
        title="Ask Claude about your skills"
        art="mcp"
        lead="Rerunix runs a local MCP server over stdio. Claude Code can then list your skills and jobs, and read results, without leaving the chat. It reads your skills and jobs. The one thing it saves is a with-and-without run your Claude records for you to rate, into .rerunix/loops/."
      />
      <Section title="Add it to Claude Code" note="Run this once in your repo. Or put the JSON below in .mcp.json.">
        <pre className="rx-well text-data font-data overflow-x-auto">claude mcp add rerunix -- npx rerunix mcp</pre>
        <pre className="rx-well text-data font-data overflow-x-auto">{JSON.stringify(mcpConfig(), null, 2)}</pre>
        <p className="text-caption rx-muted">Same thing from the command line: npx rerunix mcp --print-config</p>
      </Section>
      <Section
        title="Try asking Claude"
        note={`These prompts come with the MCP server. In Claude Code, type / and pick one, or copy a line below. ${from}`}
      >
        <ul className="flex flex-col">
          {prompts.map((p) => (
            <li key={p.name} className="flex flex-wrap items-center gap-default py-tight border-b rx-line last:border-b-0">
              <span className="flex flex-col gap-map-x1 flex-1 min-w-0">
                <span className="text-label">{p.title}</span>
                <span className="text-caption rx-muted">{p.description}</span>
                <code className="text-data font-data rx-link break-all">{p.command}</code>
              </span>
              <CopyButton text={p.command} />
            </li>
          ))}
        </ul>
      </Section>
      <Section title={`${MCP_TOOLS.length} tools`} note="Every answer says whether it is sample data.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tool</TableHead>
              <TableHead>What it answers</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {MCP_TOOLS.map((t) => (
              <TableRow key={t.name}>
                <TableCell className="text-data font-data">{t.name}</TableCell>
                <TableCell className="text-body py-map-x2">{t.description}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </>
  );
}
