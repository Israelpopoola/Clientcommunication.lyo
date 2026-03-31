/**
 * lib/ai/confidence.ts
 *
 * Confidence Score Calculator
 *
 * Produces a 0.0–1.0 score estimating how reliable the AI response is.
 * The score is a weighted composite of:
 *   1. Search result quality (did we find strong matches in Q&A or docs?)
 *   2. Coverage of the user's query by retrieved content
 *   3. Response length heuristic (very short = possibly unsure)
 *   4. Penalty for hedging language in the AI response
 *
 * This score drives the auto-send vs. escalate decision.
 * Adjust weights via CONFIDENCE_* env vars.
 */

import type { SearchResult } from '@/types';

// ---- Tunable weights (override via env vars) -------------

const WEIGHT_SEARCH_QUALITY    = parseFloat(process.env.CONF_W_SEARCH    ?? '0.50');
const WEIGHT_QUERY_COVERAGE    = parseFloat(process.env.CONF_W_COVERAGE  ?? '0.25');
const WEIGHT_RESPONSE_QUALITY  = parseFloat(process.env.CONF_W_RESPONSE  ?? '0.25');

// Phrases that indicate the AI is uncertain — penalise confidence
const HEDGE_PHRASES = [
  "i'm not sure",
  "i don't know",
  "i cannot",
  "i can't",
  "i am unable",
  "i don't have",
  "i do not have",
  "you should consult",
  "please consult",
  "i recommend consulting",
  "i cannot provide legal",
  "i don't have information",
  "uncertain",
  "unclear",
  "not certain",
  "not aware",
  "i'm unable",
];

// ---- Scoring functions ------------------------------------

/**
 * Score derived from search result quality.
 * High similarity from Q&A/docs = high confidence.
 *
 * @param results - Ranked search results (highest similarity first)
 */
function scoreSearchQuality(results: SearchResult[]): number {
  if (results.length === 0) return 0.1; // No supporting evidence

  // Weighted average of top-3 results (diminishing weight)
  const top = results.slice(0, 3);
  const weights = [0.6, 0.3, 0.1];
  let score = 0;
  let totalWeight = 0;

  top.forEach((r, i) => {
    const w = weights[i] ?? 0.05;
    // Boost preset_qa hits over document hits (curated = more reliable)
    const typeBoost = r.type === 'preset_qa' ? 1.15 : 1.0;
    score += r.similarity * typeBoost * w;
    totalWeight += w;
  });

  return Math.min(score / totalWeight, 1.0);
}

/**
 * Score based on how well the retrieved content covers the user query.
 * Uses simple term overlap between query words and search result content.
 *
 * @param userMessage - The client's raw message
 * @param results - Retrieved search results
 */
function scoreQueryCoverage(userMessage: string, results: SearchResult[]): number {
  if (results.length === 0) return 0.1;

  // Extract meaningful words from the query (skip stopwords)
  const stopwords = new Set([
    'a','an','the','is','it','in','on','at','to','for','of','and','or',
    'but','was','be','are','have','has','do','does','can','what','how',
    'when','where','who','i','my','me','we','our','you','your',
  ]);

  const queryWords = userMessage
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopwords.has(w));

  if (queryWords.length === 0) return 0.5; // Can't measure, neutral

  const combinedContent = results
    .map((r) => r.content)
    .join(' ')
    .toLowerCase();

  const coveredTerms = queryWords.filter((w) => combinedContent.includes(w));
  return coveredTerms.length / queryWords.length;
}

/**
 * Score based on the AI response quality.
 * Penalises hedging language and rewards substantive responses.
 *
 * @param aiResponse - The generated AI response text
 */
function scoreResponseQuality(aiResponse: string): number {
  const lower = aiResponse.toLowerCase();

  // Check for hedging phrases
  const hedgeCount = HEDGE_PHRASES.filter((phrase) => lower.includes(phrase)).length;
  const hedgePenalty = Math.min(hedgeCount * 0.2, 0.6); // Max 60% penalty

  // Reward responses that are substantive (100–400 chars is ideal)
  const lengthScore =
    aiResponse.length < 30
      ? 0.3  // Too short — possibly failed
      : aiResponse.length < 100
      ? 0.6
      : aiResponse.length < 500
      ? 1.0
      : 0.85; // Very long responses can be unfocused

  return Math.max(lengthScore - hedgePenalty, 0.05);
}

// ---- Main export ------------------------------------------

/**
 * Calculates a composite confidence score for an AI-generated response.
 *
 * @param userMessage - The original client message
 * @param aiResponse - The AI-generated response text
 * @param searchResults - Search results used to inform the response
 * @returns Confidence score between 0.0 and 1.0
 */
export function calculateConfidence(
  userMessage: string,
  aiResponse: string,
  searchResults: SearchResult[]
): number {
  const responseScore = scoreResponseQuality(aiResponse);

  // No KB results — Leo is answering from general knowledge.
  // KB-search and coverage weights don't apply; score purely on response quality.
  if (searchResults.length === 0) {
    return Math.round(Math.min(Math.max(responseScore, 0.0), 1.0) * 10000) / 10000;
  }

  const searchScore   = scoreSearchQuality(searchResults);
  const coverageScore = scoreQueryCoverage(userMessage, searchResults);

  const composite =
    searchScore   * WEIGHT_SEARCH_QUALITY  +
    coverageScore * WEIGHT_QUERY_COVERAGE  +
    responseScore * WEIGHT_RESPONSE_QUALITY;

  // Clamp to [0.0, 1.0] and round to 4 decimal places
  return Math.round(Math.min(Math.max(composite, 0.0), 1.0) * 10000) / 10000;
}

/**
 * Returns a human-readable label for a confidence score.
 * Useful for firm dashboard display.
 */
export function confidenceLabel(score: number): string {
  if (score >= 0.85) return 'Very High';
  if (score >= 0.70) return 'High';
  if (score >= 0.50) return 'Medium';
  if (score >= 0.30) return 'Low';
  return 'Very Low';
}
