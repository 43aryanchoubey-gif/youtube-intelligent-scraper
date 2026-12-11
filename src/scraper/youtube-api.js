/**
 * YouTube Data API v3 Wrapper
 * Handles all YouTube API interactions
 */

import { google } from 'googleapis';
import dotenv from 'dotenv';

dotenv.config();

const youtube = google.youtube({
  version: 'v3',
  auth: process.env.YOUTUBE_API_KEY
});

/**
 * Extract channel ID from URL or return as-is if already an ID
 */
export function extractChannelId(input) {
  // If it's already a channel ID (starts with UC)
  if (input.startsWith('UC') && input.length === 24) {
    return input;
  }

  // Extract from various YouTube URL formats
  const patterns = [
    /youtube\.com\/channel\/(UC[\w-]{22})/,
    /youtube\.com\/@([\w-]+)/,
    /youtube\.com\/c\/([\w-]+)/,
    /youtube\.com\/user\/([\w-]+)/
  ];

  for (const pattern of patterns) {
    const match = input.match(pattern);
    if (match) {
      return match[1];
    }
  }

  return input; // Return as-is, might be a handle
}

/**
 * Get channel details by ID or handle
 */
export async function getChannelDetails(channelInput) {
  try {
    const channelId = extractChannelId(channelInput);

    // Try by ID first
    let response = await youtube.channels.list({
      part: ['snippet', 'statistics', 'contentDetails'],
      id: [channelId]
    });

    // If not found, try by custom URL/handle
    if (!response.data.items || response.data.items.length === 0) {
      response = await youtube.channels.list({
        part: ['snippet', 'statistics', 'contentDetails'],
        forHandle: channelId
      });
    }

    if (!response.data.items || response.data.items.length === 0) {
      throw new Error(`Channel not found: ${channelInput}`);
    }

    const channel = response.data.items[0];

    return {
      id: channel.id,
      name: channel.snippet.title,
      description: channel.snippet.description,
      thumbnail_url: channel.snippet.thumbnails.high?.url || channel.snippet.thumbnails.default?.url,
      subscriber_count: parseInt(channel.statistics.subscriberCount || 0),
      video_count: parseInt(channel.statistics.videoCount || 0),
      url: `https://www.youtube.com/channel/${channel.id}`,
      uploads_playlist_id: channel.contentDetails.relatedPlaylists.uploads
    };
  } catch (error) {
    console.error(`Error fetching channel details: ${error.message}`);
    throw error;
  }
}

/**
 * Get all video IDs from a channel's uploads playlist
 */
export async function getChannelVideoIds(uploadsPlaylistId, maxResults = 50) {
  const videoIds = [];
  let nextPageToken = null;
  let totalFetched = 0;

  try {
    do {
      const response = await youtube.playlistItems.list({
        part: ['contentDetails'],
        playlistId: uploadsPlaylistId,
        maxResults: Math.min(50, maxResults - totalFetched), // YouTube API max is 50
        pageToken: nextPageToken
      });

      const items = response.data.items || [];
      videoIds.push(...items.map(item => item.contentDetails.videoId));

      totalFetched += items.length;
      nextPageToken = response.data.nextPageToken;

      console.log(`   Fetched ${totalFetched} video IDs...`);

      // Stop if we've reached the desired number of videos
      if (totalFetched >= maxResults) {
        break;
      }
    } while (nextPageToken);

    return videoIds;
  } catch (error) {
    console.error(`Error fetching video IDs: ${error.message}`);
    throw error;
  }
}

/**
 * Get detailed information for multiple videos
 * Batches requests to minimize API quota usage
 */
export async function getVideosDetails(videoIds) {
  const videos = [];
  const batchSize = 50; // YouTube API allows max 50 IDs per request

  try {
    for (let i = 0; i < videoIds.length; i += batchSize) {
      const batch = videoIds.slice(i, i + batchSize);

      const response = await youtube.videos.list({
        part: ['snippet', 'contentDetails', 'statistics'],
        id: batch
      });

      const items = response.data.items || [];

      for (const video of items) {
        videos.push({
          id: video.id,
          title: video.snippet.title,
          description: video.snippet.description,
          duration: parseDuration(video.contentDetails.duration),
          views: parseInt(video.statistics.viewCount || 0),
          likes: parseInt(video.statistics.likeCount || 0),
          upload_date: video.snippet.publishedAt,
          thumbnail_url: video.snippet.thumbnails.high?.url || video.snippet.thumbnails.default?.url,
          url: `https://www.youtube.com/watch?v=${video.id}`,
          language: video.snippet.defaultLanguage || video.snippet.defaultAudioLanguage || 'en',
          tags: JSON.stringify(video.snippet.tags || []),
          category_id: video.snippet.categoryId
        });
      }

      console.log(`   Fetched details for ${i + batch.length}/${videoIds.length} videos`);
    }

    return videos;
  } catch (error) {
    console.error(`Error fetching video details: ${error.message}`);
    throw error;
  }
}

/**
 * Parse ISO 8601 duration to seconds
 * Example: PT1H23M45S -> 5025 seconds
 */
function parseDuration(isoDuration) {
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;

  const hours = parseInt(match[1] || 0);
  const minutes = parseInt(match[2] || 0);
  const seconds = parseInt(match[3] || 0);

  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Format seconds to human-readable duration
 */
export function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Format view count to human-readable format
 */
export function formatViews(views) {
  if (views >= 1000000) {
    return `${(views / 1000000).toFixed(1)}M`;
  }
  if (views >= 1000) {
    return `${(views / 1000).toFixed(1)}K`;
  }
  return views.toString();
}
