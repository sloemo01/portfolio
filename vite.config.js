import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Vercel runs the files in api/ itself. This does the same for `npm run dev`,
// with the keys from .env.local (git ignores that file).
const api = {
  name: 'api',
  configureServer(server) {
    const env = loadEnv('development', server.config.root, '')
    for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TYPHOON_API_KEY', 'GROQ_API_KEY', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) if (env[k]) process.env[k] = env[k]
    server.middlewares.use('/api/bob', async (req, res) => {
      res.status = (code) => { res.statusCode = code; return res }
      res.json = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)) }
      try {
        let raw = ''
        for await (const chunk of req) raw += chunk
        req.body = raw ? JSON.parse(raw) : {}
        await (await server.ssrLoadModule('/api/bob.js')).default(req, res)
      } catch (e) { res.status(500).json({ say: null }); console.error(e) }
    })
  },
}

export default defineConfig({
  plugins: [react(), api],
  worker: { format: 'es' },
})
