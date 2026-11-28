import sanitizeHtml from 'sanitize-html';

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

/**
 * Strips all HTML tags and attributes from a string.
 * Use this as a class-transformer @Transform() function on any DTO field
 * that accepts user-authored text (bio, descriptions, comments, messages, etc.)
 * to prevent stored XSS.
 *
 * sanitize-html escapes the text it keeps ("&" -> "&amp;"); we store plain text instead.
 * Output is always escaped where it is rendered: React in the web apps, escapeHtml() in emails.
 */
export function stripHtml(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
  }).replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, (e) => ENTITIES[e]);
}
