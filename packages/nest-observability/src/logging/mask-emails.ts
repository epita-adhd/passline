/**
 * Matches whole words, with the rest of the address if there is one, and whole escapes (`\n`).
 * A word may hold accents, and in a URL an encoded `+`, `'` or accent (`%2B`, `%27`, `%C3%A9`).
 */
const WORD_OR_ESCAPE =
  /\\(?:u[\da-f]{4}|.)|([\p{L}\p{M}\w.+-])(?:[\p{L}\p{M}\w.+'-]|%(?:2[b7]|[89a-f][\da-f]))*(?:(@|%40)([\p{L}\p{M}\w.-]+\.\p{L}{2,}))?/giu;

/** Takes a finished JSON log line and masks its email addresses (`a***@example.com`), wherever they are. */
export function maskEmails(line: string): string {
  return line.replace(
    WORD_OR_ESCAPE,
    (match: string, first: string, at: string | undefined, domain: string) =>
      at ? `${first}***${at}${domain}` : match
  );
}
