export type Waiter = {
  until: (
    ready: () => boolean,
    what: string,
    diagnose?: () => string,
  ) => Promise<void>;
  changed: () => void;
  describePending: () => string[];
};

type Pending = {
  ready: () => boolean;
  what: string;
  diagnose?: () => string;
  resolve: () => void;
  reject: (error: unknown) => void;
};

export function createWaiter(observe: (notify: () => void) => void): Waiter {
  const pending = new Set<Pending>();

  const changed = () => {
    for (const waiting of [...pending]) {
      try {
        if (waiting.ready()) {
          pending.delete(waiting);
          waiting.resolve();
        }
      } catch (error) {
        pending.delete(waiting);
        waiting.reject(error);
      }
    }
  };

  observe(changed);

  return {
    until: (ready, what, diagnose) =>
      new Promise<void>((resolve, reject) => {
        if (ready()) {
          resolve();

          return;
        }

        pending.add({ ready, what, diagnose, resolve, reject });
      }),
    changed,
    describePending: () =>
      [...pending].map(({ what, diagnose }) =>
        diagnose === undefined ? what : `${what} :: ${diagnose()}`,
      ),
  };
}

const observeDocument = (notify: () => void) => {
  if (
    typeof MutationObserver === "undefined" ||
    typeof document === "undefined"
  ) {
    return;
  }

  new MutationObserver(notify).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
};

export const waiter = createWaiter(observeDocument);

export const { until, changed } = waiter;

if (typeof window !== "undefined") {
  (window as unknown as { __lookWaiting: () => string[] }).__lookWaiting = () =>
    waiter.describePending();
}
