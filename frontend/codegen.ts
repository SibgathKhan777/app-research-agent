import type { CodegenConfig } from "@graphql-codegen/cli";

// Types for every GraphQL operation in src/, from the SDL the backend exports:
//   python -m backend.graphql_api > frontend/schema.graphql && npm run codegen
const config: CodegenConfig = {
  schema: "schema.graphql",
  documents: ["src/**/*.{ts,tsx}", "!src/gql/**/*"],
  ignoreNoDocuments: true,
  generates: {
    "src/gql/": {
      preset: "client",
      presetConfig: { fragmentMasking: false },
      config: {
        documentMode: "string",   // operations ship as strings: no graphql-js in the browser bundle
        enumsAsTypes: true,
        useTypeImports: true,
        scalars: { JSON: "unknown", DateTime: "string" },
      },
    },
  },
};
export default config;
