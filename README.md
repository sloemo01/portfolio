# sloemo portfolio

My portfolio is a chat. Ask it something, and Bob types the answer while he floats in a 3D sea.

**Live:** [www.sloemo.me](https://www.sloemo.me)

![The portfolio: a 3D sea at the top and a chat below it](docs/portfolio.webp)

## What's in it

- **A chat** designed after [DeepSeek Harness GPUI](https://github.com/sloemo01/deepseek-harness-gpui), with written answers for the common questions
- **Bob's AI** for everything else. It runs on the server with strict limits, or in the visitor's own browser with Qwen3 0.6B
- **A live 3D sea** in WebGL with real time of day, weather, ships, a ghost ship and a Kraken
- **[Bob](https://github.com/sloemo01/bob)**, who lays out the page when it loads and reacts to the weather
- **Small things to play with**, like the model picker and the water button, each with a download

## Run it

```bash
npm install
npm run dev
```

It works without any keys. Bob then keeps to the written answers.

## Turn on Bob's AI

Put these in `.env.local`, which git ignores:

```
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
```

The token needs permission to use Workers AI. `npm run check-key` tells you if something is wrong and never prints the key.

Online, the AI also needs a small Redis database to count questions: `KV_REST_API_URL` and `KV_REST_API_TOKEN`, which Upstash sets for you on Vercel. Without it the AI stays off, so nobody can use up your allowance. The limits are at the top of [`api/_limits.js`](api/_limits.js).

## Find your way around

| Folder | What's there |
| --- | --- |
| `src/chat` | The chat, its answers (`brain.js`) and the AI's notes (`mind.js`) |
| `src/sea` | The sea, sky, weather, ships and the Kraken |
| `src/engine` | How Bob's faces turn into each other |
| `src/components` | Bob, the intro, and the small things to play with |
| `api` | Bob's online AI and its limits |
| `test` | Tests, run with `npm test` |

## License

[MIT](LICENSE). Use it, change it, sell what you make with it. Just keep the license note.

If you make it your own, please swap in your own photo, resume, projects and answers. Borrowed parts are listed in [THIRD-PARTY.md](THIRD-PARTY.md).
