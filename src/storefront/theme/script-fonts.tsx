"use client";

import { useEffect } from "react";
import { scriptLetters } from "./fonts";

/**
 * Adds the theme's stylesheet for Japanese or Chinese once the page shows
 * such letters, and not before: a page without them is sent none of it.
 * Until it arrives, and without scripts, those letters show in the device's
 * own font.
 */
export function ScriptFonts({ href }: { href: string }) {
  useEffect(() => {
    const add = () => {
      if (document.head.querySelector(`link[href="${href}"]`)) return true;
      if (!scriptLetters.test(document.body.textContent ?? "")) return false;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.append(link);
      return true;
    };
    if (add()) return;
    // A dish list that arrives later, or the next page, may have them.
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      waiting ??= setTimeout(() => {
        waiting = undefined;
        if (add()) observer.disconnect();
      }, 300);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      clearTimeout(waiting);
    };
  }, [href]);
  return null;
}
