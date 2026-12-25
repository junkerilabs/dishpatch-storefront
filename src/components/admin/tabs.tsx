"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "cn";

/**
 * Parts of one screen, one shown at a time. The chosen tab has the ink
 * underline; arrow keys move between tabs.
 */
export function Tabs(props: TabsPrimitive.Root.Props) {
  return <TabsPrimitive.Root {...props} />;
}

export function TabList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      className={cn(
        "border-line flex gap-1 overflow-x-auto border-b [scrollbar-width:none]",
        className,
      )}
      {...props}
    />
  );
}

export function Tab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        "text-ink2 data-active:text-ink data-active:border-ink hover:text-ink -mb-px inline-flex min-h-11 cursor-pointer items-center border-0 border-b-2 border-transparent bg-transparent px-3 text-[15px] font-bold whitespace-nowrap data-disabled:cursor-not-allowed data-disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

export function TabPanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return <TabsPrimitive.Panel className={cn("pt-4", className)} {...props} />;
}
