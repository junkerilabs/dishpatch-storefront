import { defineConfig } from "orval";

const input = { target: "./openapi/dishpatch.json" };

export default defineConfig({
  api: {
    input,
    output: {
      mode: "tags-split",
      target: "./src/api/generated/endpoints",
      schemas: "./src/api/generated/model",
      client: "react-query",
      httpClient: "fetch",
      headers: true,
      clean: true,
      mock: { generators: [{ type: "msw" }], indexMockFiles: true },
      override: {
        mutator: { path: "./src/api/http.ts", name: "apiFetch" },
        // apiFetch throws ApiProblem, so callers only ever see a success.
        fetch: { forceSuccessResponse: true },
        query: { signal: true },
      },
    },
  },
  zod: {
    input,
    output: {
      mode: "tags-split",
      target: "./src/api/generated/zod",
      client: "zod",
      fileExtension: ".zod.ts",
      clean: true,
    },
  },
});
