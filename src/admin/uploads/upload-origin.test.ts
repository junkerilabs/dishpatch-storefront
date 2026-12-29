import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";

// MEDIA_UPLOAD_ORIGIN, the picture storage the admin may send photos to.

afterEach(() => {
  vi.unstubAllEnvs();
});

const storage = "https://bucket.storage.example.com";

/** What a page may connect to, by the path its rule is set for. */
async function connects(origin: string) {
  vi.resetModules();
  vi.stubEnv("MEDIA_UPLOAD_ORIGIN", origin);
  const { default: config } = await import("../../../next.config");
  const rules = (await config.headers?.()) ?? [];
  return (path: string) =>
    rules
      .find(({ source }) => source === path)
      ?.headers.find(({ key }) => key === "Content-Security-Policy")
      ?.value.split("; ")
      .find((rule) => rule.startsWith("connect-src"))
      ?.split(" ");
}

test("only the admin may send files to the picture storage", async () => {
  const to = await connects(storage);
  expect(to("/admin/:path*")).toContain(storage);
  expect(to("/:path*")).toContain("'self'");
  expect(to("/:path*")).not.toContain(storage);
});

test("a value that is not one origin stops the build", async () => {
  for (const origin of [`${storage}/`, `${storage}/bucket`, "bucket", "*"])
    await expect(connects(origin)).rejects.toThrow("MEDIA_UPLOAD_ORIGIN");
});

// No check builds the image, so a setting left out here would only be noticed
// when a server blocks every upload (DS-113).
test("a server's photo settings reach the build and the running image", () => {
  const read = (name: string) => readFileSync(name, "utf8");
  for (const name of [
    "PHOTO_RESIZE",
    "MEDIA_PUBLIC_ORIGIN",
    "MEDIA_UPLOAD_ORIGIN",
  ]) {
    expect(read("deploy/.env.example")).toContain(`\n${name}=\n`);
    expect(read("deploy/deploy.sh")).toContain(
      `--build-arg ${name}="$(setting ${name})"`,
    );
    // Once for the build and once for the image that runs.
    expect(read("Dockerfile").split(`${name}=$${name}`)).toHaveLength(3);
  }
});
