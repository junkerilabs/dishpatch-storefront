import type { Metadata } from "next";
import { Idea } from "@/admin/ideas/idea";
import { IdeaMenu } from "@/admin/ideas/menu";
import { MenuScreen } from "@/admin/menu/menu-screen";

export const metadata: Metadata = { title: "Menu" };

export default function MenuPage() {
  return <Idea idea={<IdeaMenu />} now={<MenuScreen />} />;
}
