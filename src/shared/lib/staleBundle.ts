/** True when a screen's code file couldn't be downloaded — on the web that's
 * almost always a tab left open across a new release, asking for a file the
 * new release no longer has. A page reload fetches the current files. */
export function isStaleBundleError(error: Error | undefined): boolean {
  if (!error) return false;
  return (
    error.name === "AsyncRequireError" ||
    error.name === "ChunkLoadError" ||
    /Loading module .* failed|dynamically imported module|Loading chunk/i.test(error.message)
  );
}
