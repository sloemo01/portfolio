import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// ---- Spotify OAuth (PKCE) + Web Playback SDK ----
// Client ID from the user's Spotify Developer app ("sloemo player").
// PKCE is a public-client flow: the Client ID is safe to embed, no
// secret needed. The redirect URI must match the registered one
// EXACTLY (http://localhost:5173 — no trailing slash).
const CLIENT_ID = '9a350fbe7fb645f5a041e90d47ca394a'
// Spotify ONLY accepts http://localhost / http://127.0.0.1 (or https)
// as redirect URIs — a LAN IP is always rejected as "Insecure". The
// dashboard has http://127.0.0.1:5173, http://localhost:5173 and
// https://sloemo-portfolio.vercel.app registered for this app.
// Use the CURRENT origin so the flow works on localhost AND Vercel.
const REDIRECT = window.location.origin
const SCOPES =
  'streaming user-read-playback-state user-modify-playback-state user-read-currently-playing user-library-read playlist-read-private user-read-recently-played'
// default track for the "press play" start state (Heat Waves — Glass Animals)
const DEFAULT_TRACK = 'spotify:track:4uLU6hMCjMI75M1A2tKUQC'

// module-level singleton — only ONE player per page session. Every
// new Spotify.Player().connect() registers a device in the user's
// Spotify Connect list; recreating players on each load/render is what
// made "sloemo player" devices pile up.
let playerInstance = null
// re-auth guard — re-auth is allowed, but never twice within 30s.
// This stops the infinite consent-page loop (agree → token → fail →
// agree → …) while still letting a genuinely stale/expired token
// re-auth when the user clicks again later. Stored in sessionStorage —
// the OAuth redirect RELOADS the page, which would reset a module
// variable and re-arm the loop.
const reAuthKey = 'sloemo-spotify-reauth-at'
const reAuthAllowed = () => {
  const last = Number(sessionStorage.getItem(reAuthKey) || 0)
  return Date.now() - last > 30000
}
const markReAuth = () => sessionStorage.setItem(reAuthKey, String(Date.now()))

const SpotifyContext = createContext(null)
export const useSpotify = () => useContext(SpotifyContext)

const b64url = (bytes) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const sha256 = async (str) => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
  return b64url(new Uint8Array(buf))
}

function SpotifyLogo({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#f2ede4" aria-hidden="true">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.5 17.3c-.2.3-.6.4-.9.2-2.4-1.5-5.5-1.8-9.1-1-.4.1-.7-.2-.8-.5-.1-.4.2-.7.5-.8 3.9-.9 7.4-.5 10 1.1.4.2.5.7.3 1zm1.5-3.3c-.3.4-.8.5-1.2.2-2.8-1.7-7-2.2-10.2-1.2-.5.1-1-.2-1.1-.7-.1-.5.2-1 .7-1.1 3.7-1.1 8.4-.6 11.6 1.4.4.3.5.9.2 1.4zm.1-3.4C15.6 8.6 9.6 8.4 6.5 9.4c-.6.2-1.2-.1-1.4-.7-.2-.6.1-1.2.7-1.4 3.6-1.1 10.2-.9 14.1 1.5.5.3.7 1 .4 1.5-.3.5-.9.7-1.4.4z" />
    </svg>
  )
}

export function SpotifyProvider({ children }) {
  const [status, setStatus] = useState('idle') // idle | authing | authed | ready
  const [error, setError] = useState(null)
  const [mode, setMode] = useState('normal') // normal | player
  const [track, setTrack] = useState(null) // { name, artists, albumArt, duration }
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [repeat, setRepeat] = useState('off') // off | context | track
  const [shuffle, setShuffle] = useState(false)
  const [volume, setVolume] = useState(0.6)
  const [btnPos, setBtnPos] = useState(null)
  const [blurred, setBlurred] = useState(false)
  const playerRef = useRef(null)
  const tokenRef = useRef(null)
  const verifierRef = useRef(null)
  const deviceIdRef = useRef(null)

  // ---- position the button LEFT of the day-slider pill ----
  useEffect(() => {
    let ro = null
    let mo = null
    let poll = null
    const timers = []
    const place = () => {
      const pill = document.querySelector('.day-slider')
      if (!pill || pill.offsetWidth === 0) return
      // vertically CENTER the button on the pill (the button is 34px,
      // the pill is shorter — top-aligning made it sit low)
      const btnH = 34
      const btnW = 34
      // Derive from the pill's own offset* values — same containing block
      // (body), same coordinate space, so this stays exact under the
      // desktop composition zoom.
      let top = 0
      let left = 0
      let node = pill
      while (node && node !== document.body) {
        top += node.offsetTop
        left += node.offsetLeft
        node = node.offsetParent
      }
      setBtnPos({
        top: top + (pill.offsetHeight - btnH) / 2,
        left: left - 10 - btnW,
      })
    }
    const setup = () => {
      const pill = document.querySelector('.day-slider')
      if (!pill) return false
      ro = new ResizeObserver(place)
      ro.observe(pill)
      // the pill's POSITION can change without its size changing (the
      // tablet cap centers the card, moving the pill) — observe the
      // home card too, so the button follows the pill wherever it lands
      const card = document.querySelector('.card')
      if (card) ro.observe(card)
      mo = new MutationObserver(() => {
        setBlurred(pill.classList.contains('is-blurred'))
        // the pill's inline POSITION changes too (state-driven) — follow
        // it, otherwise the button keeps a stale spot until the next
        // resize (pill repositions and the button doesn't)
        place()
      })
      mo.observe(pill, { attributes: true, attributeFilter: ['class', 'style'] })
      setBlurred(pill.classList.contains('is-blurred'))
      place()
      return true
    }
    if (!setup()) {
      poll = setInterval(() => {
        if (setup()) clearInterval(poll)
      }, 400)
    }
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const vv = window.visualViewport
    vv?.addEventListener('resize', place)
    vv?.addEventListener('scroll', place)
    // settle timers: the layout can shift AFTER mount (tablet cap,
    // fonts loading, images) — re-place a few times so the button
    // always ends up beside the pill
    ;[300, 800, 1500, 3000].forEach((ms) => timers.push(setTimeout(place, ms)))
    return () => {
      clearInterval(poll)
      timers.forEach(clearTimeout)
      ro?.disconnect()
      mo?.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      vv?.removeEventListener('resize', place)
      vv?.removeEventListener('scroll', place)
    }
  }, [])

  // ---- OAuth: exchange the ?code= on return, or resume a saved token ----
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    if (code) {
      history.replaceState({}, '', window.location.pathname)
      exchange(code).catch((e) => {
        setError('Auth failed: ' + e.message)
        setStatus('idle')
      })
      return
    }
    const saved = localStorage.getItem('sloemo-spotify-token')
    if (saved) {
      tokenRef.current = saved
      // if the token is past its 1h life, silently refresh it before
      // anything else — the user never sees the expiry
      const expires = Number(localStorage.getItem('sloemo-spotify-expires') || 0)
      if (expires && Date.now() > expires) {
        refreshToken()
          .then((fresh) => {
            tokenRef.current = fresh
            setStatus('authed')
          })
          .catch(() => {
            // refresh failed (revoked/expired refresh token) — clear
            // and let the user re-auth on click
            localStorage.removeItem('sloemo-spotify-token')
            localStorage.removeItem('sloemo-spotify-refresh')
            localStorage.removeItem('sloemo-spotify-expires')
            setStatus('idle')
          })
      } else {
        setStatus('authed')
      }
      // NO auto-connect here — connecting on every page load spawns a
      // new device in Spotify Connect each visit. The player connects
      // lazily when the user clicks the button.
    }
  }, [])

  const startAuth = async () => {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(64)))
    verifierRef.current = verifier
    // CRITICAL: the auth redirect fully reloads the page — React refs
    // are wiped. The verifier must survive in sessionStorage so the
    // token exchange (after the redirect back) can send it.
    sessionStorage.setItem('sloemo-spotify-verifier', verifier)
    const challenge = await sha256(verifier)
    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      response_type: 'code',
      redirect_uri: REDIRECT,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      scope: SCOPES,
    })
    setStatus('authing')
    window.location.href = `https://accounts.spotify.com/authorize?${params}`
  }

  const exchange = async (code) => {
    const verifier =
      verifierRef.current || sessionStorage.getItem('sloemo-spotify-verifier')
    if (!verifier) throw new Error('missing code verifier — re-auth')
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT,
        client_id: CLIENT_ID,
        code_verifier: verifier,
      }),
    })
    if (!res.ok) throw new Error('token exchange failed')
    const data = await res.json()
    sessionStorage.removeItem('sloemo-spotify-verifier')
    tokenRef.current = data.access_token
    localStorage.setItem('sloemo-spotify-token', data.access_token)
    localStorage.setItem('sloemo-spotify-refresh', data.refresh_token || '')
    localStorage.setItem(
      'sloemo-spotify-expires',
      String(Date.now() + (data.expires_in || 3600) * 1000)
    )
    setStatus('authed')
    connectPlayer(data.access_token)
  }

  // silent refresh — Spotify access tokens die after 1h, but the
  // refresh token exchanges for a fresh one with NO user interaction.
  // This is the "forever" part: as long as the user has authed once,
  // the token keeps renewing itself invisibly.
  const refreshToken = async () => {
    const refresh = localStorage.getItem('sloemo-spotify-refresh')
    if (!refresh) throw new Error('no refresh token')
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh,
        client_id: CLIENT_ID,
      }),
    })
    if (!res.ok) throw new Error('refresh failed')
    const data = await res.json()
    tokenRef.current = data.access_token
    localStorage.setItem('sloemo-spotify-token', data.access_token)
    if (data.refresh_token) {
      localStorage.setItem('sloemo-spotify-refresh', data.refresh_token)
    }
    localStorage.setItem(
      'sloemo-spotify-expires',
      String(Date.now() + (data.expires_in || 3600) * 1000)
    )
    return data.access_token
  }

  const connectPlayer = (token) => {
    if (window.Spotify?.Player) {
      initPlayer(token)
      return
    }
    window.onSpotifyWebPlaybackSDKReady = () => initPlayer(token)
    if (!document.querySelector('script[src*="spotify-player.js"]')) {
      const s = document.createElement('script')
      s.src = 'https://sdk.scdn.co/spotify-player.js'
      s.async = true
      document.body.appendChild(s)
    }
  }

  const initPlayer = (token) => {
    // singleton: reuse the existing player if one is already connected
    if (playerInstance) {
      playerRef.current = playerInstance
      // the device id lives in a React ref — wiped by the reload that
      // brought us here. Restore it from sessionStorage (the ready
      // event already fired in the previous page).
      deviceIdRef.current = sessionStorage.getItem('sloemo-spotify-device')
      setStatus('ready')
      setMode('player')
      // restore the current track/state so the player shows what's
      // actually playing instead of "ready to play"
      playerInstance
        .getCurrentState()
        .then((s) => {
          if (!s) return
          const t = s.track_window.current_track
          setTrack({
            name: t.name,
            artists: t.artists.map((a) => a.name).join(', '),
            albumArt: t.album.images?.[0]?.url || null,
            duration: s.duration,
          })
          setPlaying(!s.paused)
          setProgress(s.position)
          setRepeat(s.repeat_mode === 0 ? 'off' : s.repeat_mode === 1 ? 'context' : 'track')
          setShuffle(!!s.shuffle)
        })
        .catch(() => {})
      return
    }
    const player = new window.Spotify.Player({
      name: 'sloemo player',
      getOAuthToken: (cb) => cb(token),
      volume: 0.6,
    })
    playerInstance = player
    playerRef.current = player
    player.addListener('ready', ({ device_id }) => {
      deviceIdRef.current = device_id
      // persist across reloads — the ready event fires once per page,
      // but the singleton player survives; the ref does not
      sessionStorage.setItem('sloemo-spotify-device', device_id)
      setError(null)   // clear any stale error from a previous attempt
      setStatus('ready')
      setMode('player')
    })
    player.addListener('not_ready', ({ device_id }) =>
      console.warn('Spotify device not ready', device_id)
    )
    player.addListener('player_state_changed', (s) => {
      if (!s) return
      const t = s.track_window.current_track
      setTrack({
        name: t.name,
        artists: t.artists.map((a) => a.name).join(', '),
        albumArt: t.album.images?.[0]?.url || null,
        duration: s.duration,
      })
      setPlaying(!s.paused)
      setProgress(s.position)
      // sync repeat/shuffle from the REAL state — the SDK reports
      // repeat_mode (0=off, 1=context, 2=track) and shuffle on every
      // state change, so the UI can never desync from Spotify
      setRepeat(s.repeat_mode === 0 ? 'off' : s.repeat_mode === 1 ? 'context' : 'track')
      setShuffle(!!s.shuffle)
    })
    player.addListener('initialization_error', ({ message }) => setError(message))
    player.addListener('authentication_error', ({ message }) => {
      // the SDK rejected the token — try the SILENT refresh first;
      // only if the refresh token is dead do we bounce to consent
      setError(message)
      refreshToken()
        .then((fresh) => {
          setError(null)
          initPlayer(fresh)
        })
        .catch(() => {
          if (reAuthAllowed()) {
            markReAuth()
            localStorage.removeItem('sloemo-spotify-token')
            localStorage.removeItem('sloemo-spotify-refresh')
            localStorage.removeItem('sloemo-spotify-expires')
            setTimeout(() => startAuth(), 800)
          }
        })
    })
    player.addListener('account_error', ({ message }) =>
      setError('Spotify Premium required: ' + message)
    )
    player.connect()
  }

  // ---- progress ticker while playing ----
  useEffect(() => {
    if (!playing || !playerRef.current) return
    const iv = setInterval(() => {
      playerRef.current
        ?.getCurrentState()
        .then((s) => {
          if (s) setProgress(s.position)
        })
        .catch(() => {})
    }, 500)
    return () => clearInterval(iv)
  }, [playing])

  const toggle = () => playerRef.current?.togglePlay()
  // next/prev via the WEB API — the SDK's nextTrack/previousTrack
  // silently fail without an active session (same bug as repeat/
  // shuffle had). The API path is the one that works.
  const next = async () => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId) return
    try {
      await fetch(
        `https://api.spotify.com/v1/me/player/next?device_id=${deviceId}`,
        { method: 'POST', headers: { Authorization: `Bearer ${t}` } }
      )
    } catch (e) {
      console.warn('next failed', e)
    }
  }
  const prev = async () => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId) return
    try {
      await fetch(
        `https://api.spotify.com/v1/me/player/previous?device_id=${deviceId}`,
        { method: 'POST', headers: { Authorization: `Bearer ${t}` } }
      )
    } catch (e) {
      console.warn('previous failed', e)
    }
  }
  const exit = () => {
    // exit pauses the music and returns the card to normal mode —
    // the player overlay unmounts, playback stops with it
    playerRef.current?.pause()
    setMode('normal')
  }
  const enter = () => {
    if (status === 'ready') setMode('player')
  }
  // repeat: off → context → track → off — via the WEB API (the SDK's
  // setRepeat silently fails without an active session; the API path
  // is the same one playTrack uses, which works)
  const cycleRepeat = async () => {
    const nextState = repeat === 'off' ? 'context' : repeat === 'context' ? 'track' : 'off'
    setRepeat(nextState)   // optimistic — the state event confirms it
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId) return
    try {
      await fetch(
        `https://api.spotify.com/v1/me/player/repeat?state=${nextState}&device_id=${deviceId}`,
        { method: 'PUT', headers: { Authorization: `Bearer ${t}` } }
      )
    } catch (e) {
      console.warn('setRepeat failed', e)
    }
  }
  const toggleShuffle = async () => {
    const nextState = !shuffle
    setShuffle(nextState)   // optimistic — the state event confirms it
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId) return
    try {
      await fetch(
        `https://api.spotify.com/v1/me/player/shuffle?state=${nextState}&device_id=${deviceId}`,
        { method: 'PUT', headers: { Authorization: `Bearer ${t}` } }
      )
    } catch (e) {
      console.warn('setShuffle failed', e)
    }
  }
  const setVol = (v) => {
    setVolume(v)
    playerRef.current?.setVolume(v)
  }
  const seek = (ms) => {
    playerRef.current?.seek(ms)
  }
  // start playback on this device (the SDK is connected but idle —
  // nothing plays until a track is pushed to the device)
  const start = async () => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId) return
    try {
      await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ uris: [DEFAULT_TRACK] }),
      })
    } catch (e) {
      console.warn('start playback failed', e)
    }
  }

  // search Spotify for tracks (Web API, needs the token)
  const search = async (q) => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    if (!t || !q.trim()) return []
    try {
      const res = await fetch(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=5`,
        { headers: { Authorization: `Bearer ${t}` } }
      )
      if (!res.ok) return []
      const data = await res.json()
      return (data.tracks?.items || []).map((tr) => ({
        uri: tr.uri,
        name: tr.name,
        artists: tr.artists.map((a) => a.name).join(', '),
        albumArt: tr.album.images?.[0]?.url || null,
        duration: tr.duration_ms,
      }))
    } catch (e) {
      console.warn('search failed', e)
      return []
    }
  }

  // play a specific track on this device — seeds a QUEUE from the
  // user's LIKED songs (picked track first, then the likes) so
  // next/prev always have somewhere to go. A lone track has no
  // context → Spotify's next/prev return 200 but change nothing.
  // Playlists/albums go through playContext (real context queue).
  const playTrack = async (uri) => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId || !uri) return
    try {
      // build the queue: the picked track first, then the user's
      // liked songs (deduped, capped at 50)
      const uris = [uri]
      try {
        const liked = await fetch('https://api.spotify.com/v1/me/tracks?limit=50', {
          headers: { Authorization: `Bearer ${t}` },
        })
        if (liked.ok) {
          const likedBody = await liked.json()
          for (const item of likedBody.items || []) {
            if (uris.length >= 50) break
            const u = item.track?.uri
            if (u && !uris.includes(u)) uris.push(u)
          }
        }
      } catch (e) {
        console.warn('liked-queue seed failed', e)
      }
      // fallback: if the liked fetch failed, seed with the artist's
      // top tracks so next/prev still work
      if (uris.length === 1) {
        const m = uri.match(/^spotify:track:(.+)$/)
        if (m) {
          try {
            const tr = await fetch(`https://api.spotify.com/v1/tracks/${m[1]}`, {
              headers: { Authorization: `Bearer ${t}` },
            })
            if (tr.ok) {
              const track = await tr.json()
              const artistId = track.artists?.[0]?.id
              if (artistId) {
                const top = await fetch(
                  `https://api.spotify.com/v1/artists/${artistId}/top-tracks?market=from_token`,
                  { headers: { Authorization: `Bearer ${t}` } }
                )
                if (top.ok) {
                  const topBody = await top.json()
                  for (const trk of topBody.tracks || []) {
                    if (uris.length >= 20) break
                    if (!uris.includes(trk.uri)) uris.push(trk.uri)
                  }
                }
              }
            }
          } catch (e) {
            console.warn('artist fallback failed — playing single track', e)
          }
        }
      }
      await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ uris }),
      })
    } catch (e) {
      console.warn('playTrack failed', e)
    }
  }

  // play a whole playlist / album on this device
  const playContext = async (uri) => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    const deviceId = deviceIdRef.current
    if (!t || !deviceId || !uri) return
    try {
      await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ context_uri: uri }),
      })
    } catch (e) {
      console.warn('playContext failed', e)
    }
  }

  // fetch the user's library: liked | playlists | recent (paginated —
  // 50 per call, offset for "load more")
  const fetchLibrary = async (kind, offset = 0) => {
    const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
    if (!t) return []
    try {
      const url =
        kind === 'liked'
          ? `https://api.spotify.com/v1/me/tracks?limit=50&offset=${offset}`
          : kind === 'playlists'
            ? `https://api.spotify.com/v1/me/playlists?limit=50&offset=${offset}`
            : `https://api.spotify.com/v1/me/player/recently-played?limit=50`
      const res = await fetch(url, { headers: { Authorization: `Bearer ${t}` } })
      if (!res.ok) return []
      const data = await res.json()
      if (kind === 'playlists') {
        return (data.items || []).map((p) => ({
          uri: p.uri,
          name: p.name,
          artists: `${p.tracks?.total || 0} tracks`,
          albumArt: p.images?.[0]?.url || null,
          isContext: true,
        }))
      }
      const items = kind === 'recent' ? data.items?.map((i) => i.track) || [] : data.items?.map((i) => i.track) || []
      return items.map((tr) => ({
        uri: tr.uri,
        name: tr.name,
        artists: tr.artists.map((a) => a.name).join(', '),
        albumArt: tr.album.images?.[0]?.url || null,
        isContext: false,
      }))
    } catch (e) {
      console.warn('fetchLibrary failed', e)
      return []
    }
  }

  const handleClick = () => {
    if (status === 'idle' || status === 'authing') {
      startAuth()
      return
    }
    // authed but not connected yet (lazy connect — no device spawns
    // until the user actually clicks)
    if (status === 'authed') {
      const t = tokenRef.current || localStorage.getItem('sloemo-spotify-token')
      if (t) {
        // probe BOTH scope groups — the library scopes AND the
        // streaming scope (the SDK rejects tokens without `streaming`
        // with "Invalid token scopes"). /me/tracks checks library;
        // /me/player checks playback scopes (403 = missing, 204/404 =
        // present). If either fails, clear + re-auth with the full
        // scope set.
        Promise.all([
          fetch('https://api.spotify.com/v1/me/tracks?limit=1', {
            headers: { Authorization: `Bearer ${t}` },
          }),
          fetch('https://api.spotify.com/v1/me/player', {
            headers: { Authorization: `Bearer ${t}` },
          }),
        ])
          .then(([libRes, playerRes]) => {
            if (libRes.status === 403 || libRes.status === 401 || playerRes.status === 403 || playerRes.status === 401) {
              // stale/expired token — try the SILENT refresh first
              // (no user interaction); only fall back to the consent
              // page if the refresh token itself is dead
              refreshToken()
                .then((fresh) => connectPlayer(fresh))
                .catch(() => {
                  if (reAuthAllowed()) {
                    markReAuth()
                    localStorage.removeItem('sloemo-spotify-token')
                    localStorage.removeItem('sloemo-spotify-refresh')
                    localStorage.removeItem('sloemo-spotify-expires')
                    startAuth()
                  } else {
                    connectPlayer(t)
                  }
                })
            } else {
              connectPlayer(t)
            }
          })
          .catch(() => connectPlayer(t))
      }
      return
    }
    if (mode === 'player') toggle()
    else enter()
  }

  return (
    <SpotifyContext.Provider
      value={{ status, error, mode, track, playing, progress, repeat, shuffle, volume, toggle, next, prev, exit, start, search, playTrack, playContext, fetchLibrary, cycleRepeat, toggleShuffle, setVol, seek }}
    >
      {children}
      {createPortal(
        <button
          type="button"
          className={`spotify-btn${blurred ? ' is-blurred' : ''}${status === 'ready' ? ' is-on' : ''}`}
          style={
            btnPos
              ? { position: 'absolute', top: btnPos.top, left: btnPos.left }
              : { position: 'absolute', top: -100, left: 10, opacity: 0 }
          }
          onClick={handleClick}
          title={status === 'ready' ? (playing ? 'Pause' : 'Play') : 'Connect Spotify'}
          aria-label="Spotify player"
        >
          <SpotifyLogo size={18} />
        </button>,
        document.body
      )}
    </SpotifyContext.Provider>
  )
}
