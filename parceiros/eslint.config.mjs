import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", ".open-next/**", ".wrangler/**", "node_modules/**", "next-env.d.ts", "cloudflare-env.d.ts", "tests/e2e/**"] },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      // Regras consultivas do React Compiler (não habilitado neste projeto): mantidas como aviso.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/incompatible-library": "off",
    },
  },
];
export default config;
