const PASTE_START = '\u001b[200~'
const PASTE_END = '\u001b[201~'

/**
 * The bytes a terminal emulator sends for a paste. Without the brackets every line break of a
 * prompt would submit it; control characters are dropped so a prompt cannot end the paste early.
 */
export function asPaste(text: string): string {
  const clean = text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
    .replace(/\n/g, '\r')
  return `${PASTE_START}${clean}${PASTE_END}`
}
