'use client'

import { BookmarkIcon } from 'lucide-react'

const API_URL = 'https://youtubeintelligent-scraper.netlify.app'

// Minified bookmarklet — runs on youtube.com in the user's browser.
// Because it executes on YouTube's domain:
//   - Access to ytInitialPlayerResponse (already in the page)
//   - Can fetch caption URLs (same-origin, no CORS block)
//   - Sends result to our API (CORS headers allow it)
function buildBookmarklet(apiUrl: string) {
  const code = `(function(){
var id=new URLSearchParams(location.search).get('v');
if(!id){alert('Open a YouTube video page first');return;}
var pr=window.ytInitialPlayerResponse;
if(!pr||!pr.captions||!pr.captions.playerCaptionsTracklistRenderer){alert('No caption data on this page. Try refreshing YouTube.');return;}
var tracks=pr.captions.playerCaptionsTracklistRenderer.captionTracks||[];
if(!tracks.length){alert('This video has no captions available.');return;}
var track=tracks.find(function(t){return t.languageCode==='en'&&t.kind!=='asr'})||tracks.find(function(t){return t.languageCode==='en'})||tracks.find(function(t){return t.languageCode&&t.languageCode.startsWith('en')})||tracks[0];
fetch(track.baseUrl+'&fmt=json3')
.then(function(r){return r.json();})
.then(function(data){
var text=(data.events||[]).flatMap(function(e){return e.segs||[];}).map(function(s){return(s.utf8||'').replace(/\\n/g,' ');}).join(' ').replace(/\\s+/g,' ').trim();
if(!text){alert('Transcript text was empty.');return Promise.reject('empty');}
return fetch('${apiUrl}/api/transcripts/bookmarklet',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({videoId:id,text:text})});
})
.then(function(r){if(r)return r.json();})
.then(function(d){if(d&&d.success)alert('\\u2713 Transcript saved ('+d.wordCount+' words). Go back to the app to view it.');})
.catch(function(e){if(e!=='empty')alert('Error: '+(e&&e.message?e.message:String(e)));});
})();`
  return 'javascript:' + encodeURIComponent(code)
}

export default function BookmarkletPage() {
  const bookmarkletHref = buildBookmarklet(API_URL)

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-8">

        <div className="text-center space-y-2">
          <div className="flex items-center justify-center gap-2 mb-4">
            <BookmarkIcon className="w-6 h-6 text-primary" />
            <h1 className="text-xl font-semibold text-foreground">Transcript Bookmarklet</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            One-click transcript capture directly from YouTube — no server, no limits.
            Runs in your browser so YouTube cannot block it.
          </p>
        </div>

        {/* Step 1 — Install */}
        <div className="rounded-lg border border-border p-5 space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Step 1 — Install once</p>
          <p className="text-sm text-foreground">Drag this button to your browser&apos;s bookmark bar:</p>
          <a
            href={bookmarkletHref}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors cursor-grab active:cursor-grabbing select-none"
            onClick={e => e.preventDefault()}
            draggable
          >
            <BookmarkIcon className="w-4 h-4" />
            Save YT Transcript
          </a>
          <p className="text-xs text-muted-foreground">
            If you cannot see your bookmark bar: press <kbd className="px-1 py-0.5 rounded bg-muted text-xs font-mono">Ctrl+Shift+B</kbd> (Windows) or <kbd className="px-1 py-0.5 rounded bg-muted text-xs font-mono">⌘+Shift+B</kbd> (Mac).
          </p>
        </div>

        {/* Step 2 — Use */}
        <div className="rounded-lg border border-border p-5 space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Step 2 — Use it</p>
          <ol className="text-sm text-foreground space-y-2 list-decimal list-inside">
            <li>Open any YouTube video in your browser</li>
            <li>Click <span className="font-medium">Save YT Transcript</span> in your bookmark bar</li>
            <li>A confirmation alert will appear: &quot;Transcript saved ✓&quot;</li>
            <li>Return to this app — the transcript is ready</li>
          </ol>
        </div>

        {/* Why this works */}
        <div className="rounded-lg border border-border p-5 space-y-2 bg-muted/20">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Why this works</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            The bookmarklet runs inside your browser on YouTube&apos;s own domain. It reads caption data that
            YouTube already loaded into the page (no extra requests to YouTube), then sends the text to our
            API. Your browser&apos;s residential IP is never involved in a blocked server request.
          </p>
        </div>

      </div>
    </div>
  )
}
