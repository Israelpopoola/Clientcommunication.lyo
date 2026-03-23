/**
 * lib/utils/html-to-text.ts
 *
 * Strips an HTML string down to clean plain text for chunking.
 * Used by the IRS publication ingestion pipeline (script + API route).
 *
 * Strategy:
 *  1. Isolate <main> element if present (IRS pages put publication body there)
 *  2. Remove blocks that are never publication content:
 *       <script>, <style>, <nav>, <header>, <footer>, <aside>,
 *       and elements whose class/id contains navigation/UI keywords
 *  3. Replace block-level tags with newlines to preserve paragraph structure
 *  4. Strip all remaining tags
 *  5. Decode common HTML entities
 *  6. Collapse whitespace
 */
export function htmlToText(html: string): string {
  let text = html;

  // 1. Isolate <main> when present
  const mainMatch = text.match(/<main[\s\S]*?>([\s\S]*?)<\/main>/i);
  if (mainMatch) text = mainMatch[1];

  // 2. Remove entire non-content blocks
  const removeBlocks = [
    /<script[\s\S]*?<\/script>/gi,
    /<style[\s\S]*?<\/style>/gi,
    /<nav[\s\S]*?<\/nav>/gi,
    /<header[\s\S]*?<\/header>/gi,
    /<footer[\s\S]*?<\/footer>/gi,
    /<aside[\s\S]*?<\/aside>/gi,
    // Elements whose class/id hints at UI chrome rather than publication text
    /<[^>]+(?:class|id)="[^"]*(?:menu|breadcrumb|sidebar|share-this|print|feedback|skip|social|related|search|alert|banner|utility)[^"]*"[\s\S]*?<\/\w+>/gi,
  ];
  for (const re of removeBlocks) text = text.replace(re, ' ');

  // 3. Block-level tags → newline so paragraphs stay separated
  text = text.replace(/<\/?(p|div|section|article|h[1-6]|li|dt|dd|tr|blockquote|pre)[^>]*>/gi, '\n');

  // 4. Strip all remaining tags
  text = text.replace(/<[^>]+>/g, '');

  // 5. Decode HTML entities
  text = text
    .replace(/&amp;/g,  '&')
    .replace(/&lt;/g,   '<')
    .replace(/&gt;/g,   '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g,  "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&[a-z]+;/gi, ' ');

  // 6. Normalise whitespace
  return text
    .replace(/\r\n/g,   '\n')
    .replace(/\t/g,     ' ')
    .replace(/ {2,}/g,  ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
