import MobileNav from '@app/components/MobileNav';
import { cn } from '@app/lib/utils/cn';
import { type HTMLAttributes, createContext, useRef, useState } from 'react';
import styles from './AppLayout.module.css';

/** The part of the page that scrolls, as the content inside it sees it. */
export interface ScrollArea {
  /** The element that scrolls. */
  element(): HTMLElement | null;
  /** Everything it scrolls: the top bar and the page's content. */
  content(): HTMLElement | null;
  /** Where the owner's view of the content begins on screen, in px: below a pinned top bar. */
  visibleTop(): number;
  /** How far down the scrolled content `element` starts, in px, wherever the area is scrolled to. */
  offsetOf(element: HTMLElement): number;
}

/** Outside an AppLayout, the browser window scrolls the whole document. */
const windowScrollArea: ScrollArea = {
  element: () => (typeof document === 'undefined' ? null : document.documentElement),
  content: () => (typeof document === 'undefined' ? null : document.body),
  visibleTop: () => 0,
  offsetOf: (element) => element.getBoundingClientRect().top + window.scrollY,
};

export const ScrollAreaContext = createContext<ScrollArea>(windowScrollArea);

interface AppLayoutProps extends HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  sidebar?: React.ReactNode;
  topBar?: React.ReactNode;
}

export default function AppLayout({
  children,
  sidebar,
  topBar,
  className = '',
  ...props
}: AppLayoutProps) {
  const mainRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const topBarSlotRef = useRef<HTMLDivElement>(null);
  const [scrollArea] = useState<ScrollArea>(() => ({
    element: () => mainRef.current,
    content: () => contentRef.current,
    visibleTop: () => {
      const areaTop = mainRef.current?.getBoundingClientRect().top ?? 0;
      const topBar = topBarSlotRef.current?.firstElementChild;
      // A top bar scrolled away ends above the area; a pinned one covers its top.
      return Math.max(areaTop, topBar?.getBoundingClientRect().bottom ?? areaTop);
    },
    offsetOf: (element) => {
      const area = mainRef.current;
      if (!area) return 0;
      return (
        element.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop
      );
    },
  }));

  return (
    <ScrollAreaContext.Provider value={scrollArea}>
      <div className={cn(styles.container, className)} {...props}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-sm focus:bg-surface-elevated focus:text-text-primary"
        >
          Skip to content
        </a>

        {/* Sidebar */}
        {sidebar && <aside className={styles.sidebarWrapper}>{sidebar}</aside>}

        {/* Main Content */}
        <main ref={mainRef} id="main-content" tabIndex={-1} className={styles.mainContent}>
          <div ref={contentRef} className={styles.content}>
            {topBar && (
              <div ref={topBarSlotRef} className={styles.topBarSlot}>
                {topBar}
              </div>
            )}
            {children}
          </div>
        </main>

        <MobileNav />
      </div>
    </ScrollAreaContext.Provider>
  );
}
