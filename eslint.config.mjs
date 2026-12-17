import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "dist/**", "standalone/**", "design-system/**", "node_modules/**", "test/fixtures/**", "next-env.d.ts"] },
];
export default config;
