import { useEffect, useRef, useState } from 'react'
import { useSpotify } from './SpotifyPlayer.jsx'

// Player mode — reuses the card's OWN slots so it feels like the card
// transformed, not an overlay pasted on top:
//   photo tile  → album art
//   "sloemo"    → track name (Fraunces, same size)
//   role line   → artist name
//   work-with-me spot → prev / play / next controls
//   search icon (left of exit) → morphs open a centered modal window
//   with search + library (liked / playlists / recent). Clicking
//   outside the window closes it. Accent = off-white (#f2ede4).
export default function PlayerOverlay() {
  const {
    status, error, mode, track, playing, progress, repeat, shuffle, volume,
    toggle, next, prev, exit, start, search, playTrack, playContext,
    fetchLibrary, cycleRepeat, toggleShuffle, setVol, seek,
  } = useSpotify()
  const [browseOpen, setBrowseOpen] = useState(false)
  const [browseClosing, setBrowseClosing] = useState(false)
  const [browseSettled, setBrowseSettled] = useState(false)   // is-on only after the flight lands
  const searchBtnRef = useRef(null)
  const browseSearchRef = useRef(null)
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [libTab, setLibTab] = useState(null) // null | liked | playlists | recent
  const [libItems, setLibItems] = useState([])
  const [libLoading, setLibLoading] = useState(false)
  const [libOffset, setLibOffset] = useState(0)
  const [dragPct, setDragPct] = useState(null) // live preview while dragging
  const barRef = useRef(null)

  // ---- lyrics ----
  const [lyricsOpen, setLyricsOpen] = useState(false)
  const [lyricsClosing, setLyricsClosing] = useState(false)
  const [lyrics, setLyrics] = useState(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [lyricsError, setLyricsError] = useState(null)
  const [lyricsScrolled, setLyricsScrolled] = useState(false)
  const lyricsBodyRef = useRef(null)
  const activeLineRef = useRef(null)
  const lastManualScroll = useRef(0)

  // LRCLIB — free, no key, no auth: synced lyrics by track + artist
  const parseLrc = (lrc) =>
    lrc
      .split('\n')
      .map((line) => {
        const m = line.match(/\[(\d+):(\d+)(?:\.(\d+))?\]\s*(.*)/)
        if (!m || !m[4]) return null
        return {
          time: +m[1] * 60000 + +m[2] * 1000 + +(m[3] || 0) * 10,
          text: m[4],
        }
      })
      .filter(Boolean)

  const fetchLyrics = async (name, artist) => {
    const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(name)}&artist_name=${encodeURIComponent(artist)}`
    const res = await fetch(url)
    if (!res.ok) throw new Error('lyrics service unavailable')
    const arr = await res.json()
    const hit = (arr || []).find((r) => r.syncedLyrics) || (arr || [])[0]
    if (!hit || !hit.syncedLyrics) throw new Error('no lyrics')
    return parseLrc(hit.syncedLyrics)
  }

  // fetch on open AND when the track changes while open
  useEffect(() => {
    if (!lyricsOpen || !track) return
    let dead = false
    setLyricsLoading(true)
    setLyricsError(null)
    setLyrics(null)
    setLyricsScrolled(false)   // fresh list starts at the top — no top fade
    fetchLyrics(track.name, track.artists)
      .then((l) => !dead && setLyrics(l))
      .catch((e) => !dead && setLyricsError(e.message))
      .finally(() => !dead && setLyricsLoading(false))
    return () => {
      dead = true
    }
  }, [lyricsOpen, track?.name])

  const closeLyrics = () => {
    if (lyricsClosing) return
    setLyricsClosing(true)
    setTimeout(() => {
      setLyricsOpen(false)
      setLyricsClosing(false)
      setLyrics(null)
      setLyricsError(null)
    }, 380)
  }

  // active line = last line whose timestamp has passed
  const activeIdx = lyrics
    ? lyrics.reduce((acc, l, i) => (l.time <= progress ? i : acc), -1)
    : -1

  // top fade: on when there's content above (scrolled down), off at
  // the top — smooth via CSS opacity transition
  const onLyricsScroll = (e) => {
    setLyricsScrolled(e.currentTarget.scrollTop > 4)
  }
  // keep the active line STUCK in the center — fires ONCE per line
  // change: one uninterrupted smooth scroll that glides the text up
  // and lands the new line dead center of the panel. No per-tick
  // re-aiming — that interrupted scrolls mid-flight and caused the
  // stutter.
  useEffect(() => {
    if (!lyricsOpen || activeIdx < 0) return
    const body = lyricsBodyRef.current
    const line = activeLineRef.current
    if (!body || !line) return
    // center the active line on the TRUE middle of the panel, clamped
    // so it never over-scrolls
    const target =
      line.offsetTop - body.clientHeight / 2 + line.clientHeight / 2
    const max = body.scrollHeight - body.clientHeight
    body.scrollTo({
      top: Math.max(0, Math.min(target, max)),
      behavior: 'smooth',
    })
  }, [activeIdx, lyricsOpen, lyrics])

  // pointer position → percent of the bar (clamped 0–100)
  const pctFromEvent = (e) => {
    const rect = barRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    return Math.min(100, Math.max(0, (x / rect.width) * 100))
  }
  const onBarDown = (e) => {
    e.preventDefault()
    setDragPct(pctFromEvent(e))
    const move = (ev) => setDragPct(pctFromEvent(ev))
    const up = (ev) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      const p = pctFromEvent(ev)
      setDragPct(null)
      if (track?.duration) seek((p / 100) * track.duration)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  if (mode !== 'player') return null

  const fmt = (ms) => {
    if (!ms) return '0:00'
    const s = Math.floor(ms / 1000)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }
  const pct = track?.duration ? Math.min(100, (progress / track.duration) * 100) : 0

  const doSearch = async (e) => {
    e.preventDefault()
    if (!q.trim()) return
    // searching takes over the list — clear the library tab so the
    // results never get hidden by a stale liked/playlists list
    setLibTab(null)
    setLibItems([])
    setLibOffset(0)
    setSearching(true)
    const r = await search(q)
    setResults(r)
    setSearching(false)
  }

  const pick = async (uri) => {
    await playTrack(uri)
    setResults([])
    setQ('')
    closeBrowse()   // reverse morph — resets the button's fly-out styles
  }

  const openLib = async (kind) => {
    if (libTab === kind) {
      setLibTab(null)
      setLibItems([])
      setLibOffset(0)
      return
    }
    // the library takes over the list — clear any search results so
    // they never linger under the library list
    setResults([])
    setQ('')
    setLibTab(kind)
    setLibLoading(true)
    const items = await fetchLibrary(kind, 0)
    setLibItems(items)
    setLibOffset(items.length)
    setLibLoading(false)
  }

  const loadMore = async () => {
    if (!libTab || libLoading) return
    setLibLoading(true)
    const more = await fetchLibrary(libTab, libOffset)
    setLibItems((prev) => [...prev, ...more])
    setLibOffset((o) => o + more.length)
    setLibLoading(false)
  }

  const pickLib = async (item) => {
    if (item.isContext) await playContext(item.uri)
    else await playTrack(item.uri)
    closeBrowse()   // reverse morph — resets the button's fly-out styles
  }

  const closeBrowse = () => {
    if (browseClosing) return
    setBrowseClosing(true)
    // reverse morph: the button flies back from the search bar to its
    // corner, then the modal unmounts
    const btn = searchBtnRef.current
    if (btn) {
      btn.style.transition =
        'transform 0.35s cubic-bezier(0.16,1,0.3,1), border-radius 0.35s cubic-bezier(0.16,1,0.3,1), opacity 0.25s ease'
      btn.style.transform = 'none'
      btn.style.borderRadius = '999px'   /* pill — not a circle anymore */
      btn.style.opacity = '1'
    }
    setTimeout(() => {
      setBrowseOpen(false)
      setBrowseClosing(false)
      setResults([])
      setQ('')
      setLibTab(null)
      setLibItems([])
      setLibOffset(0)
    }, 380)
  }

  // THE MORPH: the search icon button flies from its corner (top
  // right, left of exit player) to the search bar inside the modal,
  // growing into the input's shape and fading out as the input takes
  // over. Reverse on close.
  const openBrowse = () => {
    setBrowseOpen(true)
    setBrowseSettled(false)   // stay DARK during the flight — the white
                              // is-on state lands only after the morph
    requestAnimationFrame(() => {
      const btn = searchBtnRef.current
      const bar = browseSearchRef.current
      if (!btn || !bar) return
      const b = btn.getBoundingClientRect()
      const t = bar.getBoundingClientRect()
      // The button's translate is applied INSIDE the same subtree that the
      // desktop composition zoom scales, so the deltas must be layout px:
      // rects are zoomed px, so divide them back. (The scale factors are
      // ratios of two rects in the same space — zoom-invariant.)
      const z = parseFloat(getComputedStyle(document.body).zoom) || 1
      const dx = (t.left - b.left) / z
      const dy = (t.top - b.top) / z
      const sx = t.width / b.width
      const sy = t.height / b.height
      btn.style.transition =
        'transform 0.35s cubic-bezier(0.16,1,0.3,1), border-radius 0.35s cubic-bezier(0.16,1,0.3,1), opacity 0.25s ease'
      btn.style.transformOrigin = 'top left'
      btn.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`
      btn.style.borderRadius = '999px'
      btn.style.opacity = '0'
    })
    setTimeout(() => setBrowseSettled(true), 400)   // flight done → white
  }

  return (
    <div className="player-overlay">
      {/* top-right: search pill (left) + exit pill (right) — only
          when a track is loaded. In the idle "ready to play" state
          the bar is hidden: the user just sees the big play button,
          no clutter. */}
      {track && (
        <div className={`player-top${browseOpen ? ' is-above' : ''}${browseClosing ? ' is-closing' : ''}`}>
        <button
          type="button"
          ref={searchBtnRef}
          className={`player-search-btn${browseOpen && !browseClosing && browseSettled ? ' is-on' : ''}`}
          onClick={() => (browseOpen ? closeBrowse() : openBrowse())}
          aria-label="Search songs"
          title="search songs"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <span className="player-search-label">search any song</span>
        </button>
        <button type="button" className="player-exit" onClick={exit}>
          exit player
        </button>
        </div>
      )}

      {error ? (
        <p className="player-error">{error}</p>
      ) : track ? (
        <>
          {/* album art — the photo tile's spot */}
          <div className="player-art">
            {track.albumArt ? (
              <img src={track.albumArt} alt={track.name} />
            ) : (
              <div className="player-art-fallback">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="#f2ede4">
                  <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.5 17.3c-.2.3-.6.4-.9.2-2.4-1.5-5.5-1.8-9.1-1-.4.1-.7-.2-.8-.5-.1-.4.2-.7.5-.8 3.9-.9 7.4-.5 10 1.1.4.2.5.7.3 1zm1.5-3.3c-.3.4-.8.5-1.2.2-2.8-1.7-7-2.2-10.2-1.2-.5.1-1-.2-1.1-.7-.1-.5.2-1 .7-1.1 3.7-1.1 8.4-.6 11.6 1.4.4.3.5.9.2 1.4zm.1-3.4C15.6 8.6 9.6 8.4 6.5 9.4c-.6.2-1.2-.1-1.4-.7-.2-.6.1-1.2.7-1.4 3.6-1.1 10.2-.9 14.1 1.5.5.3.7 1 .4 1.5-.3.5-.9.7-1.4.4z" />
                </svg>
              </div>
            )}
          </div>

          {/* track name + artist */}
          <div className="player-meta">
            <span className="player-title">{track.name}</span>
            <span className="player-artist">{track.artists}</span>
          </div>

          {/* progress — day-slider language: thin dark track, white
              thumb, off-white fill; drag to scrub, release to seek */}
          <div className="player-progress">
            <div
              className="player-bar"
              ref={barRef}
              onPointerDown={onBarDown}
              role="slider"
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(dragPct ?? pct)}
            >
              <div
                className="player-bar-fill"
                style={{ width: `${dragPct ?? pct}%` }}
              />
              <div
                className="player-bar-thumb"
                style={{ left: `${dragPct ?? pct}%` }}
              />
            </div>
            <div className="player-times">
              <span>{fmt(dragPct != null ? (dragPct / 100) * track.duration : progress)}</span>
              <span>{fmt(track.duration)}</span>
            </div>
          </div>

          {/* bottom band — lyrics (left) · transport (CENTER) · volume
              (right). One grid row so all three sit on the same center
              line and the transport is centered in the card regardless
              of how wide the side items are. Desktop only: mobile turns
              this into `display: contents` so the three keep their own
              absolute positioning there. */}
          <div className="player-bottom">
          <div className="player-controls">
            <button
              type="button"
              className={`player-ctl player-ctl-sm${shuffle ? ' is-on' : ''}`}
              onClick={toggleShuffle}
              aria-label="Shuffle"
              title="shuffle"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 3h5v5" />
                <path d="M4 20 21 3" />
                <path d="M21 16v5h-5" />
                <path d="m15 15 6 6" />
                <path d="M4 4l5 5" />
              </svg>
            </button>
            <button type="button" className="player-ctl" onClick={prev} aria-label="Previous">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
              </svg>
            </button>
            <button type="button" className="player-ctl player-play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>
            <button type="button" className="player-ctl" onClick={next} aria-label="Next">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
              </svg>
            </button>
            <button
              type="button"
              className={`player-ctl player-ctl-sm${repeat !== 'off' ? ' is-on' : ''}`}
              onClick={cycleRepeat}
              aria-label="Repeat"
              title={repeat === 'off' ? 'repeat off' : repeat === 'context' ? 'repeat all' : 'repeat one'}
            >
              {repeat === 'track' ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m17 2 4 4-4 4" />
                  <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                  <path d="m7 22-4-4 4-4" />
                  <path d="M21 13v1a4 4 0 0 1-4 4H3" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m17 2 4 4-4 4" />
                  <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                  <path d="m7 22-4-4 4-4" />
                  <path d="M21 13v1a4 4 0 0 1-4 4H3" />
                </svg>
              )}
              {repeat === 'track' && <span className="player-repeat-badge">1</span>}
            </button>
          </div>

          {/* volume — OUTSIDE the transport row (a transformed parent
              would anchor it to the row, not the card) */}
          <div className="player-vol">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5 6 9H2v6h4l5 4z" />
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            </svg>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={(e) => setVol(parseFloat(e.target.value))}
              aria-label="Volume"
              className="player-vol-slider"
            />
          </div>

          {/* bottom-left: stage-mic lyrics button — aligned with the
              transport controls row (same bottom offset, mirrored left) */}
          <div className="player-side">
            <button
              type="button"
              className={`player-lyrics-btn${lyricsOpen ? ' is-on' : ''}`}
              onClick={() => (lyricsOpen ? closeLyrics() : setLyricsOpen(true))}
              aria-label="Lyrics"
              title="lyrics"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 8.5-5.27 5.27a1 1 0 0 0 0 1.41l2.59 2.59a1 1 0 0 0 1.41 0L16 12.5" />
                <path d="m7.88 10.98 5.53 5.53" />
                <path d="M2 22h20" />
                <path d="M12 2v6.5" />
              </svg>
              lyrics
            </button>
          </div>
          </div>
        </>
      ) : (
        <div className="player-idle">
          <div className="player-art player-art-idle">
            <div className="player-art-fallback">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="#f2ede4">
                <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.5 17.3c-.2.3-.6.4-.9.2-2.4-1.5-5.5-1.8-9.1-1-.4.1-.7-.2-.8-.5-.1-.4.2-.7.5-.8 3.9-.9 7.4-.5 10 1.1.4.2.5.7.3 1zm1.5-3.3c-.3.4-.8.5-1.2.2-2.8-1.7-7-2.2-10.2-1.2-.5.1-1-.2-1.1-.7-.1-.5.2-1 .7-1.1 3.7-1.1 8.4-.6 11.6 1.4.4.3.5.9.2 1.4zm.1-3.4C15.6 8.6 9.6 8.4 6.5 9.4c-.6.2-1.2-.1-1.4-.7-.2-.6.1-1.2.7-1.4 3.6-1.1 10.2-.9 14.1 1.5.5.3.7 1 .4 1.5-.3.5-.9.7-1.4.4z" />
              </svg>
            </div>
          </div>
          <p className="player-idle-text">ready to play</p>
          <button type="button" className="player-ctl player-play" onClick={start} aria-label="Start playback">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          </button>
        </div>
      )}

      {/* browse modal — search + library, centered, blur behind */}
      {browseOpen && (
        <div
          className={`player-browse-backdrop${browseClosing ? ' is-closing' : ''}`}
          onClick={closeBrowse}
        >
          <div
            className={`player-browse${browseClosing ? ' is-closing' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <form className="player-browse-search" onSubmit={doSearch} ref={browseSearchRef}>
              <svg
                className="player-browse-search-icon"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="search any song…"
                aria-label="Search Spotify"
                autoFocus
              />
            </form>

            <div className="player-lib">
              <button
                type="button"
                className={`player-lib-tab${libTab === 'liked' ? ' is-on' : ''}`}
                onClick={() => openLib('liked')}
              >
                liked
              </button>
              <button
                type="button"
                className={`player-lib-tab${libTab === 'playlists' ? ' is-on' : ''}`}
                onClick={() => openLib('playlists')}
              >
                playlists
              </button>
              <button
                type="button"
                className={`player-lib-tab${libTab === 'recent' ? ' is-on' : ''}`}
                onClick={() => openLib('recent')}
              >
                recent
              </button>
            </div>

            {searching && <p className="player-browse-hint">searching…</p>}
            {results.length > 0 && (
              <div className="player-browse-list">
                {results.map((r) => (
                  <button type="button" key={r.uri} className="player-result" onClick={() => pick(r.uri)}>
                    {r.albumArt && <img src={r.albumArt} alt="" />}
                    <span className="player-result-meta">
                      <span className="player-result-name">{r.name}</span>
                      <span className="player-result-artist">{r.artists}</span>
                    </span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="player-result-play">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                ))}
              </div>
            )}

            {libLoading && <p className="player-browse-hint">loading…</p>}
            {libTab && !libLoading && libItems.length > 0 && (
              <div className="player-browse-list">
                {libItems.map((r) => (
                  <button type="button" key={r.uri} className="player-result" onClick={() => pickLib(r)}>
                    {r.albumArt && <img src={r.albumArt} alt="" />}
                    <span className="player-result-meta">
                      <span className="player-result-name">{r.name}</span>
                      <span className="player-result-artist">{r.artists}</span>
                    </span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="player-result-play">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                ))}
                {libItems.length % 50 === 0 && (
                  <button type="button" className="player-more" onClick={loadMore}>
                    load more
                  </button>
                )}
              </div>
            )}
            {libTab && !libLoading && libItems.length === 0 && (
              <p className="player-browse-hint">nothing here</p>
            )}
          </div>
        </div>
      )}
      {/* lyrics modal — karaoke view, same morph language as search */}
      {lyricsOpen && (
        <div
          className={`player-browse-backdrop${lyricsClosing ? ' is-closing' : ''}`}
          onClick={closeLyrics}
        >
          <div
            className={`player-browse player-lyrics${lyricsClosing ? ' is-closing' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="player-lyrics-head">
              <span className="player-lyrics-title">{track?.name}</span>
              <span className="player-lyrics-artist">{track?.artists}</span>
            </div>
            {lyricsLoading && <p className="player-browse-hint">loading lyrics…</p>}
            {lyricsError && (
              <p className="player-browse-hint">no lyrics found for this track</p>
            )}
            {lyrics && (
              <div className="player-lyrics-stage">
                <div
                  className="player-lyrics-body"
                  ref={lyricsBodyRef}
                  onScroll={onLyricsScroll}
                >
                  {lyrics.map((l, i) => (
                    <p
                      key={i}
                      ref={i === activeIdx ? activeLineRef : null}
                      className={`player-lyric-line${i === activeIdx ? ' is-active' : ''}`}
                    >
                      {l.text}
                    </p>
                  ))}
                </div>
                {/* edge fades — bottom always, top only when content
                    has scrolled up (smooth opacity transition) */}
                <div className={`player-lyrics-fade player-lyrics-fade-top${lyricsScrolled ? ' is-on' : ''}`} />
                <div className="player-lyrics-fade player-lyrics-fade-bottom" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
