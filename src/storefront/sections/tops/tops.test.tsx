import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { locationsFixture, siteFixture } from "@/storefront/site/site-fixture";
import { themeNames } from "@/storefront/theme";
import { PlainHeader } from "../plain";
import { registry } from "../registry";
import { slideSeconds, TopMedia } from "./top-media";

let lessMotion = false;
let connection: { saveData?: boolean; effectiveType?: string } | undefined;

beforeEach(() => {
  lessMotion = false;
  connection = undefined;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce") && lessMotion,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  Object.defineProperty(navigator, "connection", {
    configurable: true,
    get: () => connection,
  });
  // jsdom has no video player, so the test keeps its state.
  const stopped = new WeakMap<HTMLMediaElement, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(
    function (this: HTMLMediaElement) {
      return stopped.get(this) ?? true;
    },
  );
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    stopped.set(this, false);
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    stopped.set(this, true);
    this.dispatchEvent(new Event("pause"));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const photos = [
  "https://img.test/1.jpg",
  "https://img.test/2.jpg",
  "https://img.test/3.jpg",
];
const shownPhoto = (container: HTMLElement) =>
  [...container.querySelectorAll("img")].findIndex((img) =>
    img.className.includes("opacity-100"),
  );
const wait = (seconds: number) =>
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });

describe("photos that change", () => {
  it("move on by themselves, and loop", () => {
    vi.useFakeTimers();
    const { container } = render(
      <TopMedia mode="CHANGING_PHOTOS" images={photos} />,
    );
    expect(shownPhoto(container)).toBe(0);
    wait(slideSeconds);
    expect(shownPhoto(container)).toBe(1);
    wait(slideSeconds * 2);
    expect(shownPhoto(container)).toBe(0);
  });

  it("can be paused and started again", () => {
    vi.useFakeTimers();
    const { container } = render(
      <TopMedia mode="CHANGING_PHOTOS" images={photos} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pause photos" }));
    wait(slideSeconds * 3);
    expect(shownPhoto(container)).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Play photos" }));
    wait(slideSeconds);
    expect(shownPhoto(container)).toBe(1);
  });

  it("stay still for a guest who prefers less motion, and still step by hand", () => {
    lessMotion = true;
    vi.useFakeTimers();
    const { container } = render(
      <TopMedia mode="CHANGING_PHOTOS" images={photos} />,
    );
    wait(slideSeconds * 3);
    expect(shownPhoto(container)).toBe(0);
    expect(screen.getByRole("button", { name: "Play photos" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(shownPhoto(container)).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous photo" }));
    expect(shownPhoto(container)).toBe(2);
    expect(screen.getByText("Photo 3 of 3")).toBeInTheDocument();
  });

  it("load the first photo first and the others when needed", () => {
    const { container } = render(
      <TopMedia mode="CHANGING_PHOTOS" images={photos} />,
    );
    const [first, second] = container.querySelectorAll("img");
    expect(first).toHaveAttribute("fetchpriority", "high");
    expect(second).toHaveAttribute("loading", "lazy");
  });

  it("is one still photo when there is only one", () => {
    const { container } = render(
      <TopMedia mode="CHANGING_PHOTOS" images={[photos[0]]} />,
    );
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the silent video", () => {
  const video = (container: HTMLElement) => container.querySelector("video");

  it("plays muted on a loop, with a pause button", () => {
    const { container } = render(
      <TopMedia
        mode="SILENT_VIDEO"
        images={photos}
        video="https://img.test/v.mp4"
      />,
    );
    const player = video(container);
    expect(player).toHaveAttribute("poster", photos[0]);
    expect(player?.muted).toBe(true);
    expect(player?.loop).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pause video" }));
    expect(screen.getByRole("button", { name: "Play video" })).toBeVisible();
  });

  it.each([
    { saveData: true },
    { effectiveType: "2g" },
    { effectiveType: "3g" },
  ])("does not load on a slow or data-saving connection: %j", (slow) => {
    connection = slow;
    const { container } = render(
      <TopMedia
        mode="SILENT_VIDEO"
        images={photos}
        video="https://img.test/v.mp4"
      />,
    );
    expect(video(container)).toBeNull();
    // The still first picture shows instead.
    expect(container.querySelector("img")).toHaveAttribute("src", photos[0]);
    // The guest can still ask for it.
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    expect(video(container)).not.toBeNull();
  });

  it("does not start for a guest who prefers less motion", () => {
    lessMotion = true;
    const { container } = render(
      <TopMedia
        mode="SILENT_VIDEO"
        images={photos}
        video="https://img.test/v.mp4"
      />,
    );
    expect(video(container)).toBeNull();
    expect(screen.getByRole("button", { name: "Play video" })).toBeVisible();
  });

  it("is a still photo when the restaurant has no video", () => {
    const { container } = render(
      <TopMedia mode="SILENT_VIDEO" images={photos} />,
    );
    expect(video(container)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the order buttons", () => {
  const Top = registry.tops.STILL_PHOTO;
  const withLocation = (offers: object) =>
    siteFixture("HIMAL", {
      locations: [{ ...locationsFixture[0], ...offers }],
    });
  const buttons = () =>
    screen
      .getAllByRole("link")
      .map((link) => link.textContent)
      .filter((text) => text !== "Sample Kitchen" && text !== "Order online");

  it("show pickup and delivery when the location offers both", async () => {
    render(<Top site={await withLocation({})} Header={PlainHeader} />);
    expect(buttons()).toEqual(["Order pickup", "Order delivery"]);
  });

  it("show only pickup for a location that does not deliver", async () => {
    render(
      <Top
        site={await withLocation({ acceptsDelivery: false })}
        Header={PlainHeader}
      />,
    );
    expect(buttons()).toEqual(["Order pickup"]);
  });

  it("show only delivery for a location with no pickup", async () => {
    render(
      <Top
        site={await withLocation({ acceptsPickup: false })}
        Header={PlainHeader}
      />,
    );
    expect(buttons()).toEqual(["Order delivery"]);
  });

  it("offer the menu when the location takes neither", async () => {
    render(
      <Top
        site={
          await withLocation({ acceptsPickup: false, acceptsDelivery: false })
        }
        Header={PlainHeader}
      />,
    );
    expect(buttons()).toEqual(["View the menu"]);
  });

  it("offer the menu alone where nobody can order", async () => {
    render(
      <Top
        site={{ ...(await withLocation({})), ordersOff: true }}
        Header={PlainHeader}
      />,
    );
    expect(buttons()).toEqual(["View the menu"]);
  });
});

describe("each theme's top", () => {
  it.each([
    "HIMAL",
    "CORNER",
    "TABLE",
    "MARQUEE",
    "STACK",
    "SMOKE",
    "FORNO",
    "COMAL",
    "SAIGON",
    "KAITO",
    "TAMARIND",
    "LANTERN",
  ] as const)(
    "%s shows the owner's headline, the open line and a finished top without a photo",
    async (theme) => {
      const site = await siteFixture(theme, {
        look: { header: "CLASSIC" },
        content: { top: { heading: "Our headline", imageUrls: [] } },
      });
      const Top = registry.tops.STILL_PHOTO;
      const { container } = render(<Top site={site} Header={PlainHeader} />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Our headline",
      );
      expect(screen.getByText("Open now · until 10 pm")).toBeVisible();
      expect(container.querySelector("img")).toBeNull();
    },
  );

  // One theme for each way the top is laid out.
  it.each(["HIMAL", "TIFFIN", "STACK", "KAITO"] as const)(
    "%s says once whether the kitchen is open, in the info strip when it has one",
    async (theme) => {
      const site = await siteFixture(theme, {
        look: { header: "INFO_STRIP" },
        content: { top: { heading: "Our headline", imageUrls: photos } },
      });
      const Top = registry.tops.STILL_PHOTO;
      render(<Top site={site} Header={registry.headers.INFO_STRIP} />);
      const strip = screen.getByRole("region", { name: "Hours and contact" });
      expect(strip).toContainElement(
        screen.getByText("Open now · until 10 pm"),
      );
    },
  );

  it("STACK sets the name as a word behind one round photo, hidden from screen readers", async () => {
    const site = await siteFixture("STACK", {
      content: {
        top: { heading: "Our headline", imageUrls: [photos[0]] },
      },
    });
    const Top = registry.tops.STILL_PHOTO;
    const { container } = render(<Top site={site} Header={PlainHeader} />);
    const word = container.querySelector("p[aria-hidden=true]");
    expect(word).toHaveTextContent("Sample Kitchen");
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("KAITO keeps one framed photo at a frame's size, and gives three the full width", async () => {
    const Top = registry.tops.STILL_PHOTO;
    const top = (imageUrls: string[]) =>
      siteFixture("KAITO", {
        content: { top: { heading: "Our headline", imageUrls } },
      });
    const one = render(
      <Top site={await top([photos[0]])} Header={PlainHeader} />,
    );
    const frame = one.container.querySelector("img")?.closest(".grid");
    expect(frame).toHaveStyle({ maxWidth: "420px" });
    one.unmount();

    const three = render(
      <Top
        site={await top([photos[0], photos[1], photos[0]])}
        Header={PlainHeader}
      />,
    );
    expect(three.container.querySelectorAll("img")).toHaveLength(3);
    expect(
      three.container.querySelector("img")?.closest(".grid"),
    ).not.toHaveStyle({ maxWidth: "420px" });
  });

  it("falls back to the restaurant's name when there is no headline", async () => {
    const site = await siteFixture("TABLE", {
      content: { top: { imageUrls: [] } },
    });
    const Top = registry.tops.SILENT_VIDEO;
    render(<Top site={site} Header={PlainHeader} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Sample Kitchen",
    );
  });

  it.each(["TABLE", "STACK", "KAITO"] as const)(
    "%s lays the over-photo header on the photo, which then fills the top",
    async (theme) => {
      const site = await siteFixture(theme, {
        look: { header: "OVER_PHOTO" },
        content: { top: { heading: "Our headline", imageUrls: [photos[0]] } },
      });
      const Top = registry.tops.STILL_PHOTO;
      const { container } = render(
        <Top site={site} Header={registry.headers.OVER_PHOTO} />,
      );
      const top = container.querySelector("section");
      // The header is inside the photo's own section, in white.
      expect(top?.querySelector("[data-header=over-photo]")).not.toBeNull();
      expect(top?.querySelector("header")?.className).toContain("text-white");
      expect(top?.querySelector("img")).toHaveAttribute("src", photos[0]);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Our headline",
      );
    },
  );

  it("keeps the theme's own top and a plain header when there is no photo", async () => {
    const site = await siteFixture("TABLE", {
      look: { header: "OVER_PHOTO" },
      content: { top: { heading: "Our headline", imageUrls: [] } },
    });
    const Top = registry.tops.STILL_PHOTO;
    const { container } = render(
      <Top site={site} Header={registry.headers.OVER_PHOTO} />,
    );
    const header = container.querySelector("header");
    expect(header?.closest("section")).toBeNull();
    expect(header?.className).not.toContain("text-white");
    expect(container.querySelector("[data-header=over-photo]")).toBeNull();
  });

  it("leaves a theme's top as it was for every other header", async () => {
    const site = await siteFixture("TABLE", {
      look: { header: "CENTERED" },
      content: { top: { heading: "Our headline", imageUrls: [photos[0]] } },
    });
    const Top = registry.tops.STILL_PHOTO;
    const { container } = render(
      <Top site={site} Header={registry.headers.CENTERED} />,
    );
    expect(container.querySelector("header")?.closest("section")).toBeNull();
  });
});

it.each(themeNames)(
  "%s offers no order on its home page where nobody can place one",
  async (theme) => {
    const site = { ...(await siteFixture(theme)), ordersOff: true };
    for (const Header of Object.values(registry.headers)) {
      const { unmount } = render(
        <registry.tops.STILL_PHOTO site={site} Header={Header} />,
      );
      expect(screen.queryAllByRole("link", { name: /order/i })).toEqual([]);
      expect(
        screen.getAllByRole("link", { name: "View the menu" }),
      ).not.toHaveLength(0);
      unmount();
    }
  },
);
