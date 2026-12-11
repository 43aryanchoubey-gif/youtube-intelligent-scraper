# Plan Review Synthesis

**Plan:** AI Pulse — Real-time AI update feed with YouTube video matching
**Reviewed by:** Jordan Mack (Dev), Priya Nair (PM), Tom Birch (Stakeholder)
**Date:** 25 March 2026

---

## Consensus Concerns

Three things all 3 reviewers flagged independently:

1. **Reddit: cut it from v1.** Jordan says the API is unreliable and the plan contradicts itself by including it but questioning it. Priya says it adds maintenance overhead before the core loop is proven. Tom asks why Reddit commentary is needed if official blogs exist. Decision: Reddit is v2.

2. **When does a user see something working?** Priya wants the UI earlier in the phase sequence. Tom asks explicitly at which phase he can give feedback. Jordan flags that building the API route before cron data exists means guessing at the response shape. Decision: reorder — cron first, UI as soon as data flows, not after all 12 phases.

3. **The "who was first" leaderboard value is unclear.** Tom is unsure what to do with it. Priya hasn't budgeted it as a v1 priority. Jordan hasn't challenged it but hasn't defended it either. Decision: build the timeline first, leaderboard is a v2 nice-to-have.

---

## Jordan's Top Points

- YouTube search query construction is completely undefined — noisy searches will produce junk matches
- `hours_after_update` requires a separate `videos.list` API call (not just search), doubling quota spend — this is unaccounted for
- Phase order is wrong: API route (Phase 9) before cron data (Phase 10) means building against empty tables

## Priya's Top Points

- No user definition anywhere in the plan — who this is for changes the entire UI direction
- 12 phases of backend before any visible output is too long; ship the feed page earlier even without YouTube matching
- No success metric defined — how do you know when v1 is done vs just deployed?

## Tom's Top Points

- 4h fetch cycle + 1x daily YouTube matching means up to ~28h lag from update to visible coverage — that's too slow for "stay current"
- Auto-add channels could pollute the main video library without user consent
- The leaderboard needs a clearer user purpose before it earns screen space

---

## Questions That Need Answers Before v2

1. What search query is constructed from an update record to find matching YouTube videos? (Jordan)
2. Does `hours_after_update` calculation account for the extra `videos.list` API call? (Jordan)
3. If a matched video is from a channel not in the DB — stored, dropped, or flagged? (Jordan)
4. Who is the primary user and what is their one core job on this page? (Priya)
5. With a 10-search daily cap, what is the prioritisation order when budget runs out? (Priya)
6. What is the v1 success metric — one number that says "this works"? (Priya)
7. At which phase is there something visible to review? (Tom)
8. What is the lag from update published → visible on /ai-pulse with YouTube coverage? (Tom)

---

## What Changes in v2

1. **Reddit cut from v1.** Phase 5 (reddit-fetcher.js) removed. Open question answered: v2.
2. **Leaderboard cut from v1.** UI in v1 is feed + matched videos only. Leaderboard is v2.
3. **Phase reordered:** Cron integration moves before API route and UI. Users see real data immediately when UI lands.
4. **YouTube search query defined:** Query = `"{tool_name} {keywords_from_title}"` filtered to channels already in the platform DB. Unmatched channels stored as external-link-only rows, not auto-added to the channels table.
5. **Quota budget split defined:** 3,000 units/day for pulse (out of 10,000 total). 10 searches + 10 video detail calls = 2,000 units. Safe margin.
6. **hours_after_update calculation:** Uses `video.publishedAt` from `videos.list` response (separate call, budgeted above).
7. **User definition added:** Senior developer staying current with AI tooling. Core job: see what dropped today and find the best YouTube coverage of it.
8. **Success metric defined:** ≥5 matched videos per week across all updates within 2 weeks of launch.
9. **Empty state designed:** Page shows updates with no video matches as "No coverage found yet — check back later."
10. **Auto-add channels:** Matched videos from channels NOT in DB are displayed as external YouTube links only. User can manually add the channel if they want it in their library.
