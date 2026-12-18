import { pathToFileURL } from 'node:url';

// True when `metaUrl` (an ES module's import.meta.url) is the script Node was launched with.
// pathToFileURL yields file:///C:/x on Windows and file:///home/x on POSIX; hand-built file:/// strings break on POSIX.
export function isMain(metaUrl, argv1 = process.argv[1]) {
  return Boolean(argv1) && metaUrl === pathToFileURL(argv1).href;
}
