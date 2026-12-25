"use client";

import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { inputClass } from "./field";

/**
 * A search box, from the boards' table toolbars. It tells the list after a
 * short pause in typing, so the server is not asked on every key.
 */
export function SearchBox({
  label,
  placeholder,
  value,
  onSearch,
  delay = 300,
}: {
  /** For screen readers: what is searched. */
  label: string;
  placeholder: string;
  value: string;
  onSearch: (value: string) => void;
  delay?: number;
}) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const search = useRef(onSearch);
  search.current = onSearch;

  // The address changed from outside (Back, a link): show its value.
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    if (text === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = text;
      search.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  return (
    <label className="relative block max-w-[360px] flex-[1_1_260px]">
      <span className="sr-only">{label}</span>
      <SearchIcon
        aria-hidden="true"
        className="text-mut absolute top-3 left-3 size-5"
      />
      <input
        type="search"
        className={cn(inputClass, "pl-10")}
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </label>
  );
}

/** A filter's drop-down: as wide as its words, from dp-core.mjs "select.in". */
export function FilterSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <select
      className={cn(inputClass, "w-auto pr-8 font-semibold", className)}
      {...props}
    />
  );
}
