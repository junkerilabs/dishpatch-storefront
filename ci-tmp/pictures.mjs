// Prints pictures into the job's log, a line at a time: from a Playwright JSON report, or a folder.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

const wanted = /move-|home-|change-time|time-changed|order-scheduled/;
const print = (name, base64) => {
  for (let i = 0; i < base64.length; i += 4000)
    console.log(`PIC|${name}|${base64.slice(i, i + 4000)}`);
};
for (const path of process.argv.slice(2)) {
  if (!existsSync(path)) continue;
  if (statSync(path).isDirectory()) {
    for (const file of readdirSync(path))
      if (wanted.test(file.replace(/\.png$/, "")))
        print(file.replace(/\.png$/, ""), readFileSync(`${path}/${file}`).toString("base64"));
    continue;
  }
  const walk = (suite) => {
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests)
        for (const result of test.results)
          for (const one of result.attachments)
            if (one.contentType === "image/png" && wanted.test(one.name))
              print(`${test.projectName}-${one.name}`, one.body ?? readFileSync(one.path).toString("base64"));
    for (const inner of suite.suites ?? []) walk(inner);
  };
  for (const suite of JSON.parse(readFileSync(path, "utf8")).suites) walk(suite);
}
