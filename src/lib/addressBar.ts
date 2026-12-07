export type AddressParams = Record<string, string | string[] | undefined>;

/** A change the owner asked for: the address it should hold, given the newest one asked for. */
export type Rewrite = (params: AddressParams) => AddressParams;

/** How the address bar reaches the router. */
export interface AddressRouter {
  /** Sends an address; answers whether it landed, or was overtaken by another navigation. */
  send(params: AddressParams): Promise<boolean>;
  /** The address the router shows now. */
  address(): AddressParams;
}

/** What the page reads from the address bar. */
export interface AddressBarView {
  /** The newest address asked for: what is typed, over the newest address sent. */
  asked: AddressParams;
  /** Whether a change is typed, waiting or on its way, so what the router shows is not yet current. */
  changing: boolean;
}

const TYPING_PAUSE_MS = 300;

/** Whether two addresses name the same parameters and values. */
function sameAddress(a: AddressParams, b: AddressParams): boolean {
  const entries = (q: AddressParams) =>
    JSON.stringify(Object.entries(q).sort(([x], [y]) => (x < y ? -1 : 1)));
  return entries(a) === entries(b);
}

/**
 * The page's address bar: every change on its way to the router, in order. A pending-promise
 * cache: one address is sent at a time, and its promise confirms it. Changes asked for while it is
 * on its way build on the newest one asked for and go together as the next send. Typing waits for a
 * pause before it is asked for. A navigation that is not one of its sends (Back, a link) replaces
 * everything it has not yet confirmed.
 */
export class AddressBar {
  /** The address the router confirmed. */
  private confirmed: AddressParams;
  /** The address on its way to the router, until its promise answers. */
  private sending: AddressParams | null = null;
  /** The newest address asked for while another is on its way; sent when that one answers. */
  private next: AddressParams | null = null;
  /** What the owner is typing, one change per key, each waiting for a typing pause. */
  private readonly typing = new Map<
    string,
    { rewrite: Rewrite; pause: ReturnType<typeof setTimeout> }
  >();
  private readonly listeners = new Set<() => void>();
  private current: AddressBarView;

  constructor(
    private readonly router: AddressRouter,
    shown: AddressParams
  ) {
    this.confirmed = shown;
    this.current = { asked: shown, changing: false };
  }

  /** The owner asked for a change now. A change they are still typing under `touches` is dropped. */
  ask(rewrite: Rewrite, touches: readonly string[] = []) {
    for (const key of touches) this.stopTyping(key);
    this.next = rewrite(this.newestSent());
    this.sendNext();
    this.changed();
  }

  /**
   * The owner is typing a change under `key`; it is asked for once typing pauses. It builds on the
   * change already typed under the key, so typing one bound of a range keeps the other.
   */
  askAfterTyping(key: string, rewrite: Rewrite) {
    const earlier = this.typing.get(key)?.rewrite;
    const typed: Rewrite = earlier ? (address) => rewrite(earlier(address)) : rewrite;
    this.stopTyping(key);
    const pause = setTimeout(() => {
      this.typing.delete(key);
      this.ask(typed);
    }, TYPING_PAUSE_MS);
    this.typing.set(key, { rewrite: typed, pause });
    this.changed();
  }

  /**
   * The router shows an address. While a send is on its way, its promise says whose it is; with
   * nothing on its way, a new address came from outside and drops what the owner is typing.
   */
  arrived(address: AddressParams) {
    if (this.sending || sameAddress(address, this.confirmed)) return;
    this.confirmed = address;
    this.stopAllTyping();
    this.changed();
  }

  /** Stops every typing pause, when the page that owns the address bar goes. */
  close() {
    this.stopAllTyping();
  }

  /** What the page reads: the newest address asked for, and whether a change is still in flight. */
  view = (): AddressBarView => this.current;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private newestSent(): AddressParams {
    return this.next ?? this.sending ?? this.confirmed;
  }

  private sendNext() {
    if (this.sending || !this.next) return;
    const address = this.next;
    this.next = null;
    this.sending = address;
    // A send the router fails never lands, as if another navigation had overtaken it.
    const answer = this.router.send(address).catch(() => false);
    void answer.then((landed) => {
      this.sending = null;
      if (landed) {
        this.confirmed = address;
      } else {
        // Another navigation overtook it: what was built on it, and what is typed, goes too.
        this.confirmed = this.router.address();
        this.next = null;
        this.stopAllTyping();
      }
      this.sendNext();
      this.changed();
    });
  }

  private stopTyping(key: string) {
    const typed = this.typing.get(key);
    if (!typed) return;
    clearTimeout(typed.pause);
    this.typing.delete(key);
  }

  private stopAllTyping() {
    for (const key of Array.from(this.typing.keys())) this.stopTyping(key);
  }

  private changed() {
    this.current = {
      asked: Array.from(this.typing.values()).reduce(
        (address, { rewrite }) => rewrite(address),
        this.newestSent()
      ),
      changing: this.typing.size > 0 || this.sending !== null || this.next !== null,
    };
    for (const listener of Array.from(this.listeners)) listener();
  }
}
