import React from "react";
import MDXComponents from "@theme-original/MDXComponents";
import useBrokenLinks from "@docusaurus/useBrokenLinks";
import useBaseUrl from "@docusaurus/useBaseUrl";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import AnatomyDrawing from "../composites/AnatomyDrawing";
import AnatomyLegend from "../composites/AnatomyLegend";
import AnatomySteps from "../composites/AnatomySteps";
import BrandSet from "../composites/BrandSet";
import CardGrid from "../composites/CardGrid";
import Hero from "../composites/Hero";
import Intro from "../composites/Intro";
import ColorScale from "../composites/ColorScale";
import Fold from "../composites/Fold";
import Grid from "../composites/Grid";
import Label from "../composites/Label";
import ModePreview from "../composites/ModePreview";
import PairsChart from "../composites/PairsChart";
import Panel from "../composites/Panel";
import Preview from "../composites/Preview";
import ReasonChain from "../composites/ReasonChain";
import SampleScreen from "../composites/SampleScreen";
import Sample from "../composites/Sample";
import Specimen from "../composites/Specimen";
import SurfaceStack from "../composites/SurfaceStack";
import TokenTable from "../composites/TokenTable";
import TokenSwatches from "../composites/TokenSwatches";
import TokenGroups from "../composites/TokenGroups";
import TypeRoles from "../composites/TypeRoles";
import Steps from "../composites/Steps";
import DecisionTree from "../composites/DecisionTree";
import DecisionAnswer from "../composites/DecisionAnswer";
import Group from "../composites/Group";
import PrimitiveTable from "../composites/PrimitiveTable";
import ColorKeys from "../composites/ColorKeys";
import FillTones from "../composites/FillTones";
import StatusColors from "../composites/StatusColors";
import ModeChanges from "../composites/ModeChanges";
import ModeConstants from "../composites/ModeConstants";
import ScaleStrip from "../composites/ScaleStrip";
import ScaleCurve from "../composites/ScaleCurve";
import ScaleWhy from "../composites/ScaleWhy";
import ScaleUses from "../composites/ScaleUses";
import ScaleOptions from "../composites/ScaleOptions";

// The pages link to sections by id: a "Because" chip opens the answer card below it (#why-...).
// Docusaurus only registers headings as link targets, so it reported those links as broken though
// they work. A section with an id registers it, so the build checks these links like any other.
function Section(props: React.ComponentProps<"section">) {
  const links = useBrokenLinks();
  if (props.id) links.collectAnchor(props.id);
  return <section {...props} />;
}

// A reason chain is a link target too (#why-...): it registers its anchor the same way.
function LinkedReasonChain(props: React.ComponentProps<typeof ReasonChain>) {
  useBrokenLinks().collectAnchor(props.data.anchor);
  return <ReasonChain {...props} />;
}

// An intro names its robot; the docs serve the robot's day and night pictures.
function RobotIntro({ robot, ...props }: Omit<React.ComponentProps<typeof Intro>, "robot"> & { robot?: string }) {
  const day = useBaseUrl(`/robots/${robot}.webp`);
  const night = useBaseUrl(`/robots/${robot}-dark.webp`);
  return <Intro {...props} robot={robot ? { day, night } : undefined} />;
}

// A panel with an id is a link target (#part-...): it registers its anchor too.
function LinkedPanel(props: React.ComponentProps<typeof Panel> & { id?: string }) {
  const links = useBrokenLinks();
  if (props.id) links.collectAnchor(props.id);
  return <Panel {...props} />;
}

// A fold is a link target too (#people): the sidebar menu opens it.
function LinkedFold(props: React.ComponentProps<typeof Fold>) {
  useBrokenLinks().collectAnchor(props.id);
  return <Fold {...props} />;
}

// A live preview's data holds its robot: the one that sleeps while Storybook is not running.
// The pages hold the site path /storybook, where open-ds.dev serves Storybook beside the docs. The dev
// server has nothing there, so in development the frames and links go to the running Storybook
// (customFields.storybook, STORYBOOK_URL or http://127.0.0.1:6006, the address Storybook prints).
function LivePreview({ data, ...props }: React.ComponentProps<typeof Preview>) {
  const live = String(useDocusaurusContext().siteConfig.customFields?.storybook ?? "").replace(/\/$/, "");
  const local = (u?: string) =>
    process.env.NODE_ENV === "development" && live && u?.startsWith("/storybook")
      ? live + u.slice("/storybook".length)
      : u;
  const shown = {
    ...data,
    frames: { light: local(data.frames.light) as string, ...(data.frames.dark && { dark: local(data.frames.dark) }) },
    ...(data.links && { links: data.links.map((l) => ({ ...l, href: local(l.href) as string })) }),
  };
  return <Preview {...props} data={shown} />;
}

// A brand's set names its brand; the docs name it the way the brand picker in the top bar does.
function NamedBrandSet({ id, children }: { id: string; children?: React.ReactNode }) {
  return <BrandSet data={{ brand: id, name: id.charAt(0).toUpperCase() + id.slice(1) }}>{children}</BrandSet>;
}

// The home page's hero names its robot too.
function RobotHero({ robot, ...props }: Omit<React.ComponentProps<typeof Hero>, "robot"> & { robot?: string }) {
  const day = useBaseUrl(`/robots/${robot}.webp`);
  const night = useBaseUrl(`/robots/${robot}-dark.webp`);
  return <Hero {...props} robot={robot ? { day, night } : undefined} />;
}

// A color scale opens on the docs' own theme, light or dark.
// It reads the theme once the page is in the browser, then opens on it.
function useDocsMode() {
  const [mode, setMode] = React.useState<"light" | "dark">("light");
  React.useEffect(() => setMode(document.documentElement.dataset.theme === "dark" ? "dark" : "light"), []);
  return mode;
}
function ThemedColorScale(props: React.ComponentProps<typeof ColorScale>) {
  const mode = useDocsMode();
  return <ColorScale key={mode} {...props} mode={mode} />;
}
// So does the pairs chart.
function ThemedPairsChart(props: React.ComponentProps<typeof PairsChart>) {
  const mode = useDocsMode();
  return <PairsChart key={mode} {...props} mode={mode} />;
}

// The composites the pages' directives name (src/remark/composites.mjs).
export default {
  ...MDXComponents,
  section: Section,
  AnatomyDrawing,
  AnatomyLegend,
  AnatomySteps,
  BrandSet: NamedBrandSet,
  CardGrid,
  ModePreview,
  PairsChart: ThemedPairsChart,
  Sample,
  SampleScreen,
  ColorScale: ThemedColorScale,
  Fold: LinkedFold,
  Grid,
  Panel: LinkedPanel,
  Hero: RobotHero,
  Intro: RobotIntro,
  Label,
  Preview: LivePreview,
  ReasonChain: LinkedReasonChain,
  Specimen,
  SurfaceStack,
  TokenTable,
  TokenSwatches,
  TokenGroups,
  TypeRoles,
  Steps,
  DecisionTree,
  DecisionAnswer,
  Group,
  PrimitiveTable,
  ColorKeys,
  FillTones,
  StatusColors,
  ModeChanges,
  ModeConstants,
  ScaleStrip,
  ScaleCurve,
  ScaleWhy,
  ScaleUses,
  ScaleOptions,
};
