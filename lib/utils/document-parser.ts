/**
 * lib/utils/document-parser.ts
 *
 * Document text extraction for uploaded PDFs and DOCX files.
 * Extracted text is chunked and stored in document_chunks for AI retrieval.
 *
 * Chunking strategy: Fixed-size character windows with overlap.
 * This can be upgraded to semantic chunking later.
 */

import { supabaseAdmin } from '@/lib/supabase/admin';

// ── Config ─────────────────────────────────────────────────

const CHUNK_SIZE    = parseInt(process.env.DOC_CHUNK_SIZE    ?? '800'); // chars per chunk
const CHUNK_OVERLAP = parseInt(process.env.DOC_CHUNK_OVERLAP ?? '100'); // overlap between chunks

// ── Text Chunking ------------------------------------------

/**
 * Splits extracted text into overlapping chunks for retrieval.
 *
 * @param text  - Full document text
 * @param size  - Target characters per chunk
 * @param overlap - Overlap chars between adjacent chunks
 */
export function chunkText(
  text: string,
  size: number = CHUNK_SIZE,
  overlap: number = CHUNK_OVERLAP
): { content: string; charStart: number; charEnd: number }[] {
  const chunks: { content: string; charStart: number; charEnd: number }[] = [];

  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + size, text.length);
    chunks.push({
      content: text.slice(start, end).trim(),
      charStart: start,
      charEnd: end,
    });

    if (end >= text.length) break;
    start = end - overlap; // Move back by overlap for context continuity
  }

  return chunks.filter((c) => c.content.length > 20); // Skip tiny chunks
}

// ── Document Ingestion Pipeline ----------------------------

/**
 * Processes an uploaded document:
 *   1. Extracts text from Supabase Storage
 *   2. Chunks the text
 *   3. Stores chunks in document_chunks table
 *   4. Updates the documents record with extracted_text and chunk_count
 *
 * Supports: .txt (inline), .pdf (via pdf-parse if installed), .docx (via mammoth).
 * For MVP: text files are processed directly; PDF/DOCX need npm packages.
 *
 * @param documentId - The document record ID
 * @param firmId     - The owning firm ID
 */
export async function ingestDocument(
  documentId: string,
  firmId: string
): Promise<{ success: boolean; chunkCount: number; error?: string }> {
  // Fetch document record
  const { data: doc, error: docError } = await supabaseAdmin
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .single();

  if (docError || !doc) {
    return { success: false, chunkCount: 0, error: 'Document not found' };
  }

  // Download file from Supabase Storage
  const { data: fileData, error: downloadError } = await supabaseAdmin.storage
    .from('documents')
    .download(doc.file_path);

  if (downloadError || !fileData) {
    return { success: false, chunkCount: 0, error: 'Failed to download file' };
  }

  // Extract text based on file type
  let extractedText = '';

  try {
    if (doc.file_type === 'txt' || doc.file_type === 'md') {
      // Plain text — read directly
      extractedText = await fileData.text();
    } else if (doc.file_type === 'pdf') {
      // PDF extraction (requires: npm install pdf-parse)
      // Dynamic import to avoid build errors if package not installed
      try {
        const pdfParse = (await import('pdf-parse')).default;
        const arrayBuffer = await fileData.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const result = await pdfParse(buffer);
        extractedText = result.text;
      } catch {
        return {
          success: false,
          chunkCount: 0,
          error: 'PDF parsing failed. Install pdf-parse: npm install pdf-parse',
        };
      }
    } else if (doc.file_type === 'docx') {
      // DOCX extraction (requires: npm install mammoth)
      try {
        const mammoth = await import('mammoth');
        const arrayBuffer = await fileData.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const result = await mammoth.extractRawText({ buffer });
        extractedText = result.value;
      } catch {
        return {
          success: false,
          chunkCount: 0,
          error: 'DOCX parsing failed. Install mammoth: npm install mammoth',
        };
      }
    } else {
      return {
        success: false,
        chunkCount: 0,
        error: `Unsupported file type: ${doc.file_type}`,
      };
    }
  } catch (err) {
    return {
      success: false,
      chunkCount: 0,
      error: `Text extraction failed: ${String(err)}`,
    };
  }

  if (!extractedText.trim()) {
    return { success: false, chunkCount: 0, error: 'No text could be extracted' };
  }

  // Clean extracted text
  const cleanText = extractedText
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Create chunks
  const chunks = chunkText(cleanText);

  // Delete any existing chunks for this document (re-ingestion)
  await supabaseAdmin
    .from('document_chunks')
    .delete()
    .eq('document_id', documentId);

  // Insert new chunks
  if (chunks.length > 0) {
    const chunkRows = chunks.map((chunk, index) => ({
      document_id: documentId,
      firm_id: firmId,
      chunk_index: index,
      content: chunk.content,
      char_start: chunk.charStart,
      char_end: chunk.charEnd,
    }));

    const { error: insertError } = await supabaseAdmin
      .from('document_chunks')
      .insert(chunkRows);

    if (insertError) {
      return {
        success: false,
        chunkCount: 0,
        error: `Failed to store chunks: ${insertError.message}`,
      };
    }
  }

  // Update document record
  await supabaseAdmin
    .from('documents')
    .update({
      extracted_text: cleanText.substring(0, 10000), // Store preview only
      chunk_count: chunks.length,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId);

  return { success: true, chunkCount: chunks.length };
}
