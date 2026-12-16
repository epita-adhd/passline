/** Matches whole words, with the rest of the address if there is one, and whole escapes (`\n`). */
const WORD_OR_ESCAPE = /\\(?:u[\da-f]{4}|.)|([\w.+-])[\w.+-]*(?:(@|%40)([\w.-]+\.[a-z]{2,}))?/gi;

/** Takes a finished JSON log line and masks its email addresses (`a***@example.com`), wherever they are. */
export function maskEmails(line: string): string {
  return line.replace(
    WORD_OR_ESCAPE,
    (match: string, first: string, at: string | undefined, domain: string) =>
      at ? `${first}***${at}${domain}` : match
  );
}
