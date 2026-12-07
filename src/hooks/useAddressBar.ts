import { AddressBar, type AddressParams } from '@app/lib/addressBar';
import { useRouter } from 'next/router';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

export type { AddressParams, Rewrite } from '@app/lib/addressBar';

/**
 * The page's address bar, bound to the router: one `AddressBar` for the page's life, read through
 * React's store binding, told whenever the router shows an address.
 */
export function useAddressBar() {
  const router = useRouter();
  const latest = useRef(router);
  latest.current = router;
  const [bar] = useState(
    () =>
      new AddressBar(
        {
          send: (params) =>
            latest.current.replace(
              { pathname: latest.current.pathname, query: params },
              undefined,
              {
                shallow: true,
              }
            ),
          address: () => latest.current.query,
        },
        router.query
      )
  );
  const { asked, changing } = useSyncExternalStore(bar.subscribe, bar.view, bar.view);

  useLayoutEffect(() => bar.arrived(router.query), [bar, router.query]);
  useEffect(() => {
    // A navigation to another page, unlike the address bar's own shallow sends, ends the typing:
    // the page stays mounted until the next one loads, and a pause ending then would send it back.
    const leaving = (_url: string, { shallow }: { shallow: boolean }) => {
      if (!shallow) bar.close();
    };
    const { events } = latest.current;
    events.on('routeChangeStart', leaving);
    return () => {
      events.off('routeChangeStart', leaving);
      bar.close();
    };
  }, [bar]);

  return {
    /** The address as the router shows it. */
    shown: router.query as AddressParams,
    /** The newest address asked for: what is typed, over the newest address sent. */
    asked,
    /** Whether a change is typed, waiting or on its way, so the address shown is not yet current. */
    changing,
    change: (...args: Parameters<AddressBar['ask']>) => bar.ask(...args),
    changeAfterPause: (...args: Parameters<AddressBar['askAfterTyping']>) =>
      bar.askAfterTyping(...args),
  };
}
