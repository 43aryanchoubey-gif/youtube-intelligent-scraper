# Jordan Mack — Developer Review

**[YouTube Matching Logic]**

The pulse-matcher.js runs once daily and caps at 10 searches, but I'm not seeing how the video matching actually works. "Searches YouTube for last-48h updates" — searches with what query? You're generating a search string from the update title? That's going to be noisy as hell. "Claude Code 1.0.5 released" as a YouTube search is going to surface completely unrelated videos. What's the actual matching signal — title similarity, channel whitelist, or are you relying purely on the `hours_after_update` field to infer "this video is a response to this release"? The match_score field exists in the schema but there's zero detail on how it's computed.

**[Reddit in Phase 1]**

You've listed Reddit as a data source and built it into the fetcher architecture, but then question 1 in Open Questions is "Reddit in v1 or v2?" That's a contradiction. Either it's in or it's out — don't build it and then hedge. Reddit's JSON API is notoriously unreliable (they've been quietly breaking unauthenticated access for months), and the "2s delay + User-Agent" mitigation is optimistic. I'd cut it from v1 entirely and make the open question moot.

**[The 4-Hour Cron vs Daily Matcher Split]**

This is a design smell. You're fetching updates every 4 hours but only matching them to YouTube videos once a day. So you could have 6 cycles of fresh updates sitting unmatched. Why not run the matcher every 4 hours with the same cap? Or, if quota is genuinely the concern, just be explicit — what's the actual YouTube Data API quota budget for this feature, given the main scraper is already consuming units? I don't see that number anywhere.

**[Schema: `hours_after_update` Computed How?]**

The `ai_pulse_video_matches` table stores `hours_after_update` but this is only meaningful if you know when the video was published relative to when the update dropped. YouTube search results don't always return `publishedAt` in the search response — you need a separate videos.list call to get that. Is that accounted for in the quota cap? Because 10 searches + 10 detail lookups is already 20 API calls, and you've only mentioned the search half.

**[Deduplication by URL Is Fragile]**

`url UNIQUE` on `ai_pulse_updates` is fine for RSS and GitHub, but GitHub release URLs are stable and RSS feed URLs are usually canonical. Reddit, however, sometimes serves the same post at multiple URLs (`old.reddit.com` vs `www.reddit.com`, permalink vs shortlink). If you ever add Reddit back, this dedup strategy will silently miss duplicates. Worth noting now before it bites you in v2.

**[Phase Ordering: Why Is the API Route Before the Cron?]**

Phase 9 is the API route, Phase 10 is cron integration. You'll have a `/api/pulse` endpoint hitting tables that have no data yet because the cron hasn't been wired up. I'd flip these — get the cron running and confirmed to be populating data, then build the UI on top of real data. Building the API route against empty tables means you're guessing at the response shape.

---

## Jordan's Key Questions

- What's the concrete YouTube search query being constructed from an update record, and how are you filtering out false positives before storing a match?
- What's the total YouTube API quota allocation for this feature, accounting for both search calls and any subsequent video detail calls — and does it coexist safely with the existing scraper quota usage?
- If a matched YouTube video is from a channel not currently in the platform's database, what happens — is it stored, silently dropped, or flagged somewhere for manual review?
