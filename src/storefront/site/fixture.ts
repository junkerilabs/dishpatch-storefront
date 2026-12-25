import type { SiteConfig } from "./config";

/**
 * A fixed design for component tests: every section type once, one switched
 * off. The demo restaurant's own design is saved through the backend by
 * e2e/local/site-design.ts. The text here is test data, not the mock-ups'.
 */
export const siteConfigFixture: SiteConfig = {
  look: {
    theme: "HIMAL",
    header: "FLOATING",
    top: "STILL_PHOTO",
    footer: "COLUMNS",
  },
  content: {
    top: {
      heading: "Cooked to order, every day",
      text: "Order for pickup and it is ready when you arrive.",
      imageUrls: ["https://images.example.test/top.jpg"],
    },
    sections: [
      {
        type: "FEATURED_DISHES",
        enabled: true,
        heading: "Most ordered",
        items: [
          { menuItemId: "018f0000-0000-7000-8000-000000000001" },
          { menuItemId: "018f0000-0000-7000-8000-000000000002" },
        ],
      },
      {
        type: "MOVING_STRIP",
        enabled: true,
        items: [
          { title: "Made fresh daily" },
          { title: "Ready in 15 minutes" },
        ],
      },
      {
        type: "DISH_SPOTLIGHTS",
        enabled: true,
        items: [
          {
            menuItemId: "018f0000-0000-7000-8000-000000000001",
            title: "The one to start with",
            text: "A short description of the dish.",
            imageUrl: "https://images.example.test/dish.jpg",
          },
        ],
      },
      {
        type: "OFFER",
        enabled: true,
        heading: "Two plates for less on Mondays",
        text: "Any two plates, all day.",
        couponCode: "MONDAY",
        imageUrl: "https://images.example.test/offer.jpg",
        items: [],
      },
      {
        type: "STORY",
        enabled: true,
        heading: "How the kitchen started",
        text: "A few sentences from the owner.",
        imageUrl: "https://images.example.test/story.jpg",
        items: [],
      },
      {
        type: "GALLERY",
        enabled: true,
        heading: "From the kitchen",
        items: [
          { imageUrl: "https://images.example.test/one.jpg", title: "One" },
          { imageUrl: "https://images.example.test/two.jpg", title: "Two" },
        ],
      },
      { type: "REWARDS", enabled: false, items: [] },
      {
        type: "FEATURING",
        enabled: true,
        items: [{ title: "Vegetarian options" }, { title: "Free parking" }],
      },
      { type: "REVIEWS", enabled: true, heading: "What guests say", items: [] },
      {
        type: "CATERING",
        enabled: true,
        heading: "Feeding a group?",
        text: "Trays for 10 to 200.",
        items: [],
      },
      {
        type: "QUESTIONS",
        enabled: true,
        heading: "Good to know",
        items: [
          { title: "Do you deliver?", text: "Pickup only for now." },
          { title: "Is there parking?", text: "Yes, behind the building." },
        ],
      },
      { type: "LOCATIONS", enabled: true, heading: "Find us", items: [] },
    ],
  },
  publishedAt: "2026-12-24T15:00:00Z",
};
