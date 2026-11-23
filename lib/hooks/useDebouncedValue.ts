"use client";
import { useEffect, useState } from "react";

/**
 * Returns `value`, but delayed until `value` has stopped changing for
 * `delayMs`. Used to avoid firing a network request on every keystroke.
 */
export function useDebouncedValue<T>(value: T, delayMs = 350): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
