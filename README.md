# BrandForge

AI content studio for brands and creators.

## Run locally

Backend (Python 3.11+):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn main:app --reload --port 8000 --env-file .env
```

Frontend (Node 18+):

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000 and register an account. Passwords are stored as PBKDF2 hashes. Login uses an HttpOnly server-side session cookie. Campaigns, assets, and publishing demo history are scoped to the signed-in user. Existing anonymous records are not assigned to new accounts.

## Configuration

Set `CORS_ORIGINS` to the exact frontend origin(s), comma-separated. For a production frontend and backend on separate domains, set `SESSION_COOKIE_SECURE=true` and `SESSION_COOKIE_SAMESITE=none`; HTTPS is required. Local development uses `SESSION_COOKIE_SECURE=false` and `SESSION_COOKIE_SAMESITE=lax`.

AI provider keys are optional. Without them BrandForge runs its clearly labeled demo content engine. LinkedIn supports OAuth and live text posts to member profiles and authorized organization pages; WordPress.com supports OAuth and live text posts to the user's selected site. These live integrations require provider credentials and `TOKEN_ENCRYPTION_KEY`. BrandForge also writes Instagram, Reels and X content, which you copy or export and post yourself.

For local OAuth setup, register these exact callbacks in the provider developer apps and set the matching backend variables:

- LinkedIn: `http://localhost:8000/api/accounts/linkedin/callback`. Enable the Share on LinkedIn product for member posts; organization publishing additionally requires the relevant Community Management permissions and an administrator role.
- WordPress.com: `http://localhost:8000/api/accounts/wordpress/callback`. Create an OAuth application in the WordPress.com Applications Manager and request post access.

For deployment, change each callback to the HTTPS backend URL, configure the same URL in the provider app, set `FRONTEND_URL` and `CORS_ORIGINS` to the frontend origin, and keep `TOKEN_ENCRYPTION_KEY` stable. Store provider secrets in the hosting provider's secret environment settings, not in Git.

Reels have two video options. **AI video** turns the Reel script into real generated footage with Gemini (`gemini-omni-1.2-flash` by default, about $0.07 per second at 720p, billed to `GEMINI_API_KEY`). **Slideshow video** is the free local storyboard renderer. It animates the script and scene copy into a branded video without a paid video API. It does not synthesize photoreal AI footage. A generated Audio Ad voiceover from the same campaign can be mixed into the Reel. New video exports require fresh asset approval before publishing.

Reel MP4 exports can include a generated voiceover from the same campaign's Audio Ad asset. Generate the voiceover in the Audio Ad editor first; text-to-speech requires `GEMINI_API_KEY`.

## Deployment

Deploy the Next.js frontend from `frontend` and set `NEXT_PUBLIC_API_URL` to the HTTPS backend URL. Deploy the FastAPI backend with a persistent disk mounted at `DATA_DIR`, set its `CORS_ORIGINS` to the deployed frontend origin, and configure secure cookie settings above. SQLite data and media must remain on persistent storage.
