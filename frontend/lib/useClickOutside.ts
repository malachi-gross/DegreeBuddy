import { useEffect, useRef } from 'react';

/**
 * Hook to handle clicking outside of an element to close modals/dropdowns
 * Also includes scroll locking to prevent background scrolling
 * @param callback Function to call when clicked outside
 * @param enabled Whether the hook is active (default: true)
 * @param lockScroll Whether to lock scroll when enabled (default: true)
 */
export function useClickOutside<T extends HTMLElement = HTMLElement>(
  callback: () => void,
  enabled: boolean = true,
  lockScroll: boolean = true
) {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!enabled) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        callback();
      }
    };

    // Use capture phase to ensure we catch the event before it's handled by children
    document.addEventListener('mousedown', handleClickOutside, true);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
    };
  }, [callback, enabled]);

  // Scroll lock effect
  useEffect(() => {
    if (!enabled || !lockScroll) return;

    // Store original overflow style
    const originalStyle = window.getComputedStyle(document.body).overflow;

    // Lock scroll
    document.body.style.overflow = 'hidden';

    // Cleanup function to restore original overflow
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, [enabled, lockScroll]);

  return ref;
}