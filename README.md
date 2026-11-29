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

AI provider keys are optional. Without them BrandForge runs its clearly labeled demo content engine. X supports OAuth 2.0 PKCE and live text/video posts once the X app credentials and encryption key are configured. Instagram, LinkedIn, and WordPress connections remain demo-only.

Reel scripts can be exported as vertical MP4 videos with the included free local storyboard renderer. It animates the script and scene copy into a branded video without a paid video API. It does not synthesize photoreal AI footage. A generated Audio Ad voiceover from the same campaign can be mixed into the Reel. New video exports require fresh asset approval before publishing.

Reel MP4 exports can include a generated voiceover from the same campaign's Audio Ad asset. Generate the voiceover in the Audio Ad editor first; text-to-speech requires `GEMINI_API_KEY`. X is available as a labeled demo publishing destination only. Live X publishing requires OAuth, X developer access, and API credits.

## Deployment

Deploy the Next.js frontend from `frontend` and set `NEXT_PUBLIC_API_URL` to the HTTPS backend URL. Deploy the FastAPI backend with a persistent disk mounted at `DATA_DIR`, set its `CORS_ORIGINS` to the deployed frontend origin, and configure secure cookie settings above. SQLite data and media must remain on persistent storage.
