/**
 * The Firestore client retries a failed read indefinitely. Without a cap, a
 * donor on a bad connection sees the loading line forever and never learns
 * anything is wrong — observed on a real page load. Capping the wait turns
 * that silence into a message they can act on.
 *
 * The timer is cleared on both settle paths, so a slow success does not leave
 * a pending timer holding the page awake.
 */
export function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    work.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}
