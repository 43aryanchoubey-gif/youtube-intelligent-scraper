/**
 * YouTube Intelligent Scraper - Main Entry Point
 * Programmatic API for scraping and analyzing YouTube channels
 */

export { scrapeChannel, scrapeMultipleChannels, getScrapingStats } from './scraper/channel-scraper.js';
export { getVideoTranscript, batchGetTranscripts, extractKeyPhrases } from './scraper/transcript.js';
export { getChannelDetails, getChannelVideoIds, getVideosDetails, formatDuration, formatViews } from './scraper/youtube-api.js';
export { analyzeVideoRelevance, analyzeMultipleVideos, getUserInterests } from './ai/relevance.js';
export { initializeDatabase, getDatabase } from './database/migrations.js';
export * as queries from './database/queries.js';

/**
 * Example Usage:
 *
 * import { scrapeChannel, analyzeMultipleVideos } from './src/index.js';
 *
 * // Scrape a channel
 * const result = await scrapeChannel('https://www.youtube.com/@Fireship', {
 *   maxVideos: 50,
 *   includeTranscripts: true
 * });
 *
 * // Analyze videos
 * const interests = ['React', 'Next.js', 'Web Development'];
 * const analysis = await analyzeMultipleVideos(
 *   result.videos.map(v => v.id),
 *   interests
 * );
 *
 * // Videos are now scored and stored in database
 * console.log('Analysis complete!', analysis);
 */
