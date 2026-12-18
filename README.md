# YouTube Stalk API (ASDxTECH)

YouTube channel lookup: profile details and latest videos for any public
channel. Parameter-based API like the Instastalk API. The home page only
lists the endpoints and parameters.

## Endpoints

All endpoints except health need the API key, as header `x-api-key: YOUR_KEY`
or query `?key=YOUR_KEY`.

- `GET /api/health` — service status, whether the API key is set (no key needed)
- `GET /api/channel?username=@YouTube&key=YOUR_KEY` — channel profile
- `GET /api/videos?username=@YouTube&key=YOUR_KEY` — latest videos

`username` accepts an `@handle`, a channel URL
(`https://www.youtube.com/@YouTube`, `https://www.youtube.com/channel/UC...`),
or a bare channel ID (`UC...`).

### `/api/channel` response

```json
{
  "ok": true,
  "developer": "Asad Rajar",
  "result": {
    "name": "YouTube",
    "handle": "@YouTube",
    "channelId": "UCBR8-60-B28hp2BmDPdntcQ",
    "avatar": "https://yt3.googleusercontent.com/...",
    "banner": "https://yt3.googleusercontent.com/...",
    "subscribers": 46900000,
    "subscribersText": "46.9M subscribers",
    "totalVideos": 1771,
    "totalViews": 1463148114,
    "description": "...",
    "country": "United States",
    "joined": null,
    "url": "https://www.youtube.com/@YouTube"
  }
}
```

Fields are `null` when YouTube does not show them (for example `joined` —
YouTube no longer includes the join date in the channel about data, and
`country`/`banner` are empty on channels that never set them).
`subscribers` is approximate when YouTube abbreviates the count
(`46.9M` → `46900000`); `subscribersText` keeps the exact shown text.

### `/api/videos` response

`result` is a list of the latest videos (up to 30, optional `&limit=`):

```json
{
  "ok": true,
  "developer": "Asad Rajar",
  "result": [
    {
      "id": "89N5SRdfMGA",
      "title": "...",
      "url": "https://www.youtube.com/watch?v=89N5SRdfMGA",
      "thumbnail": "https://i.ytimg.com/vi/89N5SRdfMGA/...",
      "viewsText": "66K views",
      "publishedText": "9 hours ago",
      "durationText": "18:36"
    }
  ]
}
```

Errors return `{ "ok": false, "developer": "Asad Rajar", "error": { "code": "...", "message": "..." } }`
— `401 unauthorized` (missing/wrong key), `400 bad_request` (bad username
format), `404 not_found` (channel does not exist), `502 upstream_error`
(YouTube page could not be read).

## Environment variables (Vercel project settings)

- `API_KEY` — any long random text you choose, 25 or more characters. The bot and your other projects send this key.

After adding or changing environment variables, redeploy the project.

## Notes

- Free route only: the public channel page (`/@handle/about` and
  `/@handle/videos`) is fetched and its `ytInitialData` JSON parsed.
  No YouTube API key and no paid service.
- YouTube changes its page renderers from time to time; parsing falls
  back through several renderer shapes, and unavailable fields come
  back `null` instead of breaking the response.
