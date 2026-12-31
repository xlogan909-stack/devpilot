/** Keeps only the last `maxLines` lines; CI errors usually sit at the end of the log. */
export function trimLog(log: string, maxLines: number): string {
  // slice(-0) would return everything, so handle 0 / negative first.
  if (maxLines <= 0) return "";
  return log.split("\n").slice(-maxLines).join("\n");
}
