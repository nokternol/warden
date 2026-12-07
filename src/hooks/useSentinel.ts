import { useCallback, useEffect, useRef } from 'react';

/** A ref for an element that calls `onIntersect` when it scrolls within 200px of the viewport. */
export function useSentinel(onIntersect: () => void) {
  const onIntersectRef = useRef(onIntersect);
  useEffect(() => {
    onIntersectRef.current = onIntersect;
  }, [onIntersect]);
  const observerRef = useRef<IntersectionObserver | null>(null);
  return useCallback((el: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!el) return;
    observerRef.current = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onIntersectRef.current();
      },
      { rootMargin: '200px' }
    );
    observerRef.current.observe(el);
  }, []);
}
