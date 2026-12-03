import { useEffect, useState } from 'react'

/**
 * `value`, but only once it has stopped changing for `delay` ms. The first
 * render returns `value` unchanged, so nothing "changes" on mount.
 */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debounced
}
