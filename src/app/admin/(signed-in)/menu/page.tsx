import type { Metadata } from "next";
import { MenuScreen } from "@/admin/menu/menu-screen";

export const metadata: Metadata = { title: "Menu" };

export default function MenuPage() {
  return <MenuScreen />;
}
