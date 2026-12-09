import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ds/table";
import { PageHeader, Section } from "@/components/parts";
import { MCP_TOOLS, mcpConfig } from "@/src/mcp/tools";

export const metadata: Metadata = { title: "Local MCP" };

export default function McpPage() {
  return (
    <>
      <PageHeader
        eyebrow="Local MCP"
        title="Ask Claude about your skills"
        art="mcp.webp"
        lead="Rerunix runs a local MCP server over stdio. Claude Code can then list your skills and jobs, and read results, without leaving the chat. It reads only; it never runs a job."
      />
      <Section title="Add it to Claude Code" note="Run this once in your repo. Or put the JSON below in .mcp.json.">
        <pre className="rx-well text-data font-data overflow-x-auto">claude mcp add rerunix -- npx rerunix mcp</pre>
        <pre className="rx-well text-data font-data overflow-x-auto">{JSON.stringify(mcpConfig(), null, 2)}</pre>
        <p className="text-caption rx-muted">Same thing from the command line: npx rerunix mcp --print-config</p>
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
