import { defineConfig } from "orval";

type Header = { schema?: unknown; content?: unknown };
type Spec = {
  paths?: Record<
    string,
    Record<
      string,
      { responses?: Record<string, { headers?: Record<string, Header> }> }
    >
  >;
};

/**
 * The backend documents its ETag, Location and Idempotent-Replayed response
 * headers without a type, which OpenAPI does not allow, so Orval refuses the
 * file. Say they are strings. Remove this once the backend's file does.
 */
function typeResponseHeaders<T>(spec: T): T {
  for (const path of Object.values((spec as Spec).paths ?? {}))
    for (const operation of Object.values(path))
      for (const response of Object.values(operation.responses ?? {}))
        for (const header of Object.values(response.headers ?? {}))
          if (!header.schema && !header.content)
            header.schema = { type: "string" };
  return spec;
}

const input = {
  target: "./openapi/dishpatch.json",
  override: { transformer: typeResponseHeaders },
};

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
