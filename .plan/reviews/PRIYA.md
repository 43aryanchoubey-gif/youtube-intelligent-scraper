# Priya Nair — Product Manager Review

**[Scope: Reddit in v1]**

I'd cut Reddit from v1, full stop. The plan already flags this as an open question, and the answer is obvious to me — Reddit is unreliable, requires special handling (delays, User-Agent spoofing, isolated error catching), and adds a third data source type to test and maintain before you've proven the core loop works. GitHub releases and RSS feeds are clean, structured, and authoritative. That's your v1. Reddit is v2 if users ask for it.

**[Who Is This Actually For]**

I kept reading this plan waiting for a user sentence. There isn't one. Is this for developers who want to stay current? For content creators tracking competitors? For team leads who want to brief their teams? The answer changes what "day one" looks like completely. If it's developers, they might just want a simple chronological feed. If it's creators, they probably want to see who's covering what fastest — the "hours_after_update" column suggests the plan is leaning this way, but it's never stated explicitly. Nail this down before writing a single line of UI.

**[Day One Experience]**

Phase 11 is the `/ai-pulse` page, and it comes after ten other phases. What does a user actually see when they land there? I need to know this now, not after the build. Is it a timeline? A table? Cards? If the YouTube matching only runs once daily and is capped at 10 searches, the feed could easily look empty or stale on launch day. What does the page look like with zero matches? With five updates and no matched videos yet? Empty states kill confidence in a new feature faster than anything else.

**[Phasing: Could We Ship Sooner]**

Twelve phases before users see anything feels like the long route. Phases 1–6 are all backend with no visible output. Could we flip this? Build the `/api/pulse` route and a basic read-only page in phase 4 or 5, even if it's only showing GitHub release data at that point. That way you're testing the real data pipeline against a real UI surface much earlier, and you can show stakeholders something working. The YouTube matching (Phase 7) is the differentiating feature, yes, but the feed itself has value before matching is live.

**[The YouTube Matching Constraint]**

Ten searches per day, last 48 hours only. That's a tight constraint — and it's buried in the architecture section rather than being front and centre in the feature description. If there are 10 updates in 48 hours across all these sources (entirely plausible during a busy week), you're at quota immediately and some updates get no video matches at all. Is there a prioritisation logic? Do Claude Code updates get searched before Reddit posts? This needs a decision, not just a cap.

**[Success Metrics]**

There are none. How do I know this feature worked? Page views? Return visits? Number of matched videos found per week? Whether users click through to videos? I'd want at least one leading indicator (are matches being found?) and one user behaviour metric (are people clicking?) before I'd call this shipped rather than just deployed.

---

## Priya's Key Questions

- Who is the primary user, and what is the single most valuable thing they should be able to do on the `/ai-pulse` page on day one?
- Given the 10-searches-per-day cap on YouTube matching, what is the prioritisation logic when there are more updates than search budget — and does that constraint make the YouTube matching feature reliable enough to ship in v1 at all?
- Can we define "done" for v1 with a success metric — even one number we'd be happy with after two weeks live?
