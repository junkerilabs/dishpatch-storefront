import {
  CakeSliceIcon,
  CookingPotIcon,
  CupSodaIcon,
  DrumstickIcon,
  FishIcon,
  FlameIcon,
  LeafIcon,
  type LucideIcon,
  SnowflakeIcon,
  SoupIcon,
  StarIcon,
  TimerIcon,
  WheatIcon,
} from "lucide-react";
import type { CommentWord, KitchenSetupRequest } from "@/api/generated/model";

// The icons and colors that dishes and comments can have on kitchen tickets.
// The kitchen app draws the same ones, in apps/kitchen/src/board/marks.tsx of
// dishpatch-apps.

export type MarkColor = CommentWord["color"];

export const markIcons = {
  FLAME: { label: "Flame", Icon: FlameIcon },
  TIMER: { label: "Timer", Icon: TimerIcon },
  STAR: { label: "Star", Icon: StarIcon },
  LEAF: { label: "Leaf", Icon: LeafIcon },
  MEAT: { label: "Meat", Icon: DrumstickIcon },
  FISH: { label: "Fish", Icon: FishIcon },
  BREAD: { label: "Bread", Icon: WheatIcon },
  POT: { label: "Pot", Icon: CookingPotIcon },
  BOWL: { label: "Bowl", Icon: SoupIcon },
  COLD: { label: "Cold", Icon: SnowflakeIcon },
  DRINK: { label: "Drink", Icon: CupSodaIcon },
  DESSERT: { label: "Dessert", Icon: CakeSliceIcon },
} satisfies Record<string, { label: string; Icon: LucideIcon }>;
export type MarkIcon = keyof typeof markIcons;

/** Each reads as small text on a white ticket. */
export const markColors: Record<MarkColor, { label: string; hex: string }> = {
  RED: { label: "Red", hex: "#C62828" },
  ORANGE: { label: "Orange", hex: "#B84300" },
  GREEN: { label: "Green", hex: "#2E7D32" },
  TEAL: { label: "Teal", hex: "#00695C" },
  BLUE: { label: "Blue", hex: "#1565C0" },
  PURPLE: { label: "Purple", hex: "#6A1B9A" },
  PINK: { label: "Pink", hex: "#C2185B" },
  BROWN: { label: "Brown", hex: "#6D4C41" },
};

/**
 * An icon and a color, each null when there is none, and whether it takes
 * longer than most. Null there means that a dish follows its category.
 */
export type Mark = {
  kitchenIcon: MarkIcon | null;
  kitchenColor: MarkColor | null;
  kitchenSlow: boolean | null;
};
export const markOf = (from?: Partial<Mark>): Mark => ({
  kitchenIcon: from?.kitchenIcon ?? null,
  kitchenColor: from?.kitchenColor ?? null,
  kitchenSlow: from?.kitchenSlow ?? null,
});

/** The colors of comments, without one for all when they have the usual one. */
export type CommentLook = Pick<KitchenSetupRequest, "commentColor"> &
  Required<Pick<KitchenSetupRequest, "commentWords">>;

/** The backend's limits. */
export const wordMax = 24;
export const wordsMax = 20;

/** What most kitchens start with. */
export const usualWords: CommentWord[] = [
  { word: "mild", color: "BLUE" },
  { word: "medium", color: "ORANGE" },
  { word: "spicy", color: "RED" },
  { word: "hot", color: "RED" },
];

/** As the backend keeps it: small letters, single spaces. */
export const tidyWord = (typed: string) =>
  typed.trim().toLowerCase().replace(/\s+/g, " ").slice(0, wordMax);
