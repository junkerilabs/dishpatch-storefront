import type { Metadata } from "next";
import { ItemEditor } from "@/admin/menu/item-editor";

export const metadata: Metadata = { title: "New item" };

export default function NewItemPage() {
  return <ItemEditor uploadOrigin={process.env.MEDIA_UPLOAD_ORIGIN ?? ""} />;
}
