// Puts a page's screenshot next to its board. From a browser test, call
// `besideBoard`. For a page anyone can open, at 1280 px and 390 px:
//   npm run board -- <page address> <Board> [name]
//   npm run board -- http://demo.localhost:3000/ ThemeHimal home
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { type Browser, chromium, type Page } from "@playwright/test";

/**
 * Where the design boards are, as plain HTML pages: `ThemeHimal.html`,
 * `AdminOrdersPhone.html` and so on. They are not in this repository.
 */
export const boardsDir = () => process.env.BOARDS_DIR ?? "";
export const widths = [1280, 390] as const;

/** A phone board is used at 390 px where there is one. */
function boardFile(board: string, width: number) {
  const phone = path.join(boardsDir(), `${board}Phone.html`);
  if (width < 700 && existsSync(phone)) return phone;
  const file = path.join(boardsDir(), `${board}.html`);
  if (!existsSync(file))
    throw new Error(
      `No board ${board}.html in ${boardsDir() || "BOARDS_DIR (not set)"}.`,
    );
  return file;
}

/** Whether a page has a board: Kaito, with one location, has no picker. */
export const hasBoard = (board: string) =>
  existsSync(path.join(boardsDir(), `${board}.html`));

/**
 * Saves one picture with the page on the left and its board on the right, at
 * the page's current width. The page is taken as it is, signed in or not.
 */
export async function besideBoard(
  browser: Browser,
  page: Page,
  board: string,
  name: string,
) {
  const width = page.viewportSize()?.width ?? 1280;
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    // A board has no viewport tag, so a phone would lay it out 980 px wide.
    isMobile: false,
  });
  const boardPage = await context.newPage();
  const file = boardFile(board, width);
  await boardPage.goto(`file://${file}`);
  await boardPage.waitForLoadState("networkidle");
  const shots = [
    {
      label: `Page at ${width} px`,
      shot: await page.screenshot({ fullPage: true }),
    },
    {
      label: `Board ${path.basename(file, ".html")}`,
      shot: await boardPage.screenshot({ fullPage: true }),
    },
  ];
  await boardPage.setViewportSize({ width: width * 2 + 72, height: 800 });
  await boardPage.setContent(
    `<body style="margin:0;padding:24px;display:flex;gap:24px;align-items:flex-start;background:#ddd;font:600 14px system-ui">${shots
      .map(
        ({ label, shot }) =>
          `<figure style="margin:0"><figcaption style="margin-bottom:8px">${label}</figcaption><img alt="" width="${width}" src="data:image/png;base64,${shot.toString("base64")}"></figure>`,
      )
      .join("")}</body>`,
  );
  const out = path.join("test-results", "boards", `${name}-${width}.png`);
  await mkdir(path.dirname(out), { recursive: true });
  await boardPage.screenshot({ path: out, fullPage: true });
  await context.close();
  return out;
}

if (import.meta.main) {
  try {
    process.loadEnvFile(".env.e2e");
  } catch {
    // BOARDS_DIR comes from the environment instead.
  }
  const [address, board, name = board] = process.argv.slice(2);
  if (!address || !board) {
    console.error("Usage: npm run board -- <page address> <Board> [name]");
    process.exit(1);
  }
  const browser = await chromium.launch();
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.goto(address);
    await page.waitForLoadState("networkidle");
    console.log(await besideBoard(browser, page, board, name));
    await page.close();
  }
  await browser.close();
}
