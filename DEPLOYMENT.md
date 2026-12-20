# Hosting AshwinChain on Your Own Domain

AshwinChain is a full-stack **Node.js + Express + WebSocket** app that serves both the REST/WebSocket ledger API and the compiled React dashboard from a single port (`PORT`, default `3000`). All API and WebSocket URLs are relative, so it works out of the box on any custom domain (with automatic `https://` and `wss://`).

---

## Step 1: Export This Project to GitHub

Use AI Studio's **GitHub** integration (in the workspace toolbar) to push this repository to a GitHub repo of your choice.

---

## Step 2: Deploy to a Host That Supports WebSockets

> **Note:** Choose a persistent Node.js / Docker host (Render, Railway, Fly.io, DigitalOcean App Platform, or a VPS). Static-only hosts cannot run the Express API or real-time `/ws` WebSocket server.

### Option A: Render (Recommended — Free Tier & Custom Domain SSL)
1. Sign in at [render.com](https://render.com) → **New → Blueprint**.
2. Connect your GitHub repository. Render automatically detects `render.yaml` and `Dockerfile`.
3. When prompted, set a strong `BLOCKCHAIN_ADMIN_PASSCODE` (8+ characters). `SESSION_SECRET` is auto-generated.
4. Click **Apply**. Your app will be live at `https://ashwinchain.onrender.com`.

### Option B: Railway
1. Sign in at [railway.app](https://railway.app) → **New Project → Deploy from GitHub Repo**.
2. Railway automatically detects `railway.toml` and `Dockerfile`.
3. Open **Variables** and add:
   - `NODE_ENV=production`
   - `BLOCKCHAIN_ADMIN_PASSCODE=<your-strong-passcode>`
   - `SESSION_SECRET=<long-random-string>`
4. Under **Settings → Networking**, click **Generate Domain** (or add your own custom domain).

### Option C: Any VPS / Docker Server
```bash
docker build -t ashwinchain .
docker run -d --name ashwinchain -p 3000:3000 \
  -e NODE_ENV=production \
  -e BLOCKCHAIN_ADMIN_PASSCODE="replace-with-strong-passcode" \
  -e SESSION_SECRET="replace-with-random-secret" \
  ashwinchain
```
Put Nginx or Caddy in front of port `3000` for HTTPS + WebSocket upgrade headers (`Upgrade` and `Connection: upgrade`).

---

## Step 3: Connect Your Custom Domain

1. In your host's dashboard (**Settings → Custom Domains** on Render or Railway), enter your domain (e.g., `ledger.yourdomain.com`).
2. Add the DNS `CNAME` (for a subdomain) or `A` record (for a root domain) shown by your host at your domain registrar (Cloudflare, Namecheap, GoDaddy, etc.).
3. Wait a few minutes for DNS propagation—SSL/TLS certificates are provisioned automatically, and WebSockets upgrade securely to `wss://`.
4. Verify the deployment by opening: `https://ledger.yourdomain.com/api/health`
