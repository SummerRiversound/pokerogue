/*
 * Stands in for `vitest` when the terminal client reuses the test harness's headless boot (`GameWrapper`)
 * outside a test run. Only the parts that boot touches are provided.
 */

export const vi = {
  fn:
    <T extends (...args: any[]) => any>(impl?: T) =>
    (...args: Parameters<T>) =>
      impl?.(...args),
};
