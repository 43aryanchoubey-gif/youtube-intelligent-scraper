/**
 * Example: Programmatic Usage
 *
 * This demonstrates using the scraper as a library in your own code
 */

import dotenv from 'dotenv';
import {
  initializeDatabase,
  scrapeChannel,
  analyzeMultipleVideos,
  getDatabase
} from './src/index.js';

dotenv.config();

async function main() {
  console.log('🚀 YouTube Intelligent Scraper - Programmatic Example\n');

  // Initialise database
  console.log('📦 Initialising database...');
  await initializeDatabase();

  // Example 1: Scrape a channel
  console.log('\n📺 Example 1: Scraping a channel\n');
  const channelResult = await scrapeChannel('https://www.youtube.com/@Fireship', {
    maxVideos: 10,
    includeTranscripts: true
  });

  console.log('\n✅ Scraped:');
  console.log(`   Channel: ${channelResult.channel.name}`);
  console.log(`   Videos: ${channelResult.videos.length}`);
  console.log(`   Transcripts: ${channelResult.transcripts.filter(t => t.transcript).length}`);

  // Example 2: Analyze videos with AI
  console.log('\n🤖 Example 2: AI Analysis\n');
  const videoIds = channelResult.videos.slice(0, 5).map(v => v.id); // First 5 videos
  const userInterests = ['JavaScript', 'Web Development', 'React'];

  const analysisResults = await analyzeMultipleVideos(videoIds, userInterests, {
    concurrency: 3 // Analyze 3 videos in parallel
  });

  console.log('\n✅ Analysis complete:');
  console.log(`   Videos analyzed: ${analysisResults.length}`);

  // Show top-scoring video
  const topVideo = analysisResults.reduce((max, curr) =>
    curr.score > max.score ? curr : max
  );
  console.log(`\n   🏆 Top video (score ${topVideo.score}/100):`);

  // Example 3: Query database
  console.log('\n📊 Example 3: Database Queries\n');
  const db = getDatabase();

  // Get all videos with scores ≥ 70
  const highScoreVideos = db.prepare(`
    SELECT
      v.title,
      r.score,
      r.estimated_learning_value as level,
      r.key_topics
    FROM videos v
    JOIN relevance_scores r ON v.id = r.video_id
    WHERE r.score >= 70
    ORDER BY r.score DESC
  `).all();

  console.log(`Found ${highScoreVideos.length} high-scoring videos:`);
  highScoreVideos.slice(0, 3).forEach(v => {
    const topics = JSON.parse(v.key_topics || '[]').join(', ');
    console.log(`   • ${v.title.substring(0, 50)}... (${v.score}/100, ${v.level})`);
    console.log(`     Topics: ${topics}`);
  });

  db.close();

  console.log('\n✨ Example complete!\n');
  console.log('💡 Try running the CLI commands:');
  console.log('   npm run scrape channel "@YourChannel"');
  console.log('   npm run analyze all');
  console.log('   npm run analyze top 10\n');
}

// Run the example
main().catch(error => {
  console.error('❌ Error:', error.message);
  process.exit(1);
});
