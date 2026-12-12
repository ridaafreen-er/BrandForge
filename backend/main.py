import os, io, json, uuid, zipfile, sqlite3, threading, mimetypes, hashlib, hmac, secrets, re, base64, logging
from contextvars import ContextVar
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Optional
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
import agents as A
import video as V
import x_platform as X
import linkedin_platform as LinkedIn
import wordpress_platform as WordPress
import instagram_platform as Instagram
from cryptography.fernet import Fernet

DATA = os.getenv("DATA_DIR", "./data"); os.makedirs(DATA + "/media", exist_ok=True)
DB = DATA + "/brandforge.db"; lock = threading.Lock(); pool = ThreadPoolExecutor(6)
current_user = ContextVar("current_user", default=None)

def q(sql, args=()):
    with lock, sqlite3.connect(DB, timeout=15) as c:
        cur = c.execute(sql, args); return cur.fetchall()
q("CREATE TABLE IF NOT EXISTS docs(kind TEXT, id TEXT PRIMARY KEY, parent TEXT, data TEXT)")
with sqlite3.connect(DB) as c:
    cols = [r[1] for r in c.execute("PRAGMA table_info(docs)")]
    if "user_id" not in cols: c.execute("ALTER TABLE docs ADD COLUMN user_id TEXT")
    c.execute("CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password_hash TEXT,created TEXT)")
    c.execute("CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,user_id TEXT,expires REAL)")
    c.execute("CREATE TABLE IF NOT EXISTS oauth_states(state TEXT PRIMARY KEY,user_id TEXT,verifier TEXT,expires REAL)")
    c.execute("CREATE TABLE IF NOT EXISTS x_accounts(user_id TEXT PRIMARY KEY,x_user_id TEXT,username TEXT,access_enc TEXT,refresh_enc TEXT,expires REAL,created TEXT)")
    c.execute("CREATE TABLE IF NOT EXISTS x_publish_jobs(user_id TEXT,asset_id TEXT,status TEXT,post_id TEXT,url TEXT,created TEXT,PRIMARY KEY(user_id,asset_id))")
    c.execute("CREATE TABLE IF NOT EXISTS social_oauth_states(state TEXT PRIMARY KEY,user_id TEXT,provider TEXT,expires REAL)")
    c.execute("CREATE TABLE IF NOT EXISTS social_accounts(platform TEXT,user_id TEXT,account_id TEXT,account_name TEXT,access_enc TEXT,refresh_enc TEXT,expires REAL,created TEXT,PRIMARY KEY(platform,user_id))")
    c.execute("CREATE TABLE IF NOT EXISTS social_publish_jobs(platform TEXT,user_id TEXT,asset_id TEXT,target_id TEXT,status TEXT,post_id TEXT,url TEXT,created TEXT,PRIMARY KEY(platform,user_id,asset_id,target_id))")
def put(kind, id, data, parent=""):
    uid = current_user.get()
    if not uid: raise HTTPException(401, "Sign in required.")
    with lock, sqlite3.connect(DB, timeout=15) as c:
        c.execute("INSERT INTO docs(kind,id,parent,data,user_id) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,parent=excluded.parent,data=excluded.data WHERE docs.user_id=excluded.user_id", (kind,id,parent,json.dumps(data),uid))
def get(kind, id):
    uid = current_user.get()
    if not uid: raise HTTPException(401, "Sign in required.")
    r = q("SELECT data FROM docs WHERE kind=? AND id=? AND user_id=?", (kind, id, uid))
    if not r: raise HTTPException(404, f"{kind} not found")
    return json.loads(r[0][0])
def listing(kind, parent=None):
    uid = current_user.get()
    if not uid: raise HTTPException(401, "Sign in required.")
    sql = "SELECT data FROM docs WHERE kind=? AND user_id=?" + (" AND parent=?" if parent else "")
    args = (kind, uid, parent) if parent else (kind, uid)
    r = q(sql, args)
    return [json.loads(x[0]) for x in r]

app = FastAPI(title="BrandForge API")
app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if x.strip()], allow_methods=["GET","POST","PUT","DELETE","OPTIONS"], allow_headers=["Content-Type"], allow_credentials=True)

@app.middleware("http")
async def session_middleware(request: Request, call_next):
    allowed_origins = [x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if x.strip()]
    origin = request.headers.get("origin")
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and origin not in allowed_origins:
        return Response(json.dumps({"detail":"Origin not allowed."}), status_code=403, media_type="application/json")
    sid = request.cookies.get("bf_session")
    uid = None
    if sid:
        row = q("SELECT user_id FROM sessions WHERE id=? AND expires>?", (sid, __import__("time").time()))
        if row: uid = row[0][0]
    token = current_user.set(uid)
    try:
        public = request.method == "OPTIONS" or request.url.path in (
            "/api/status", "/api/auth/register", "/api/auth/login", "/api/auth/me", "/api/auth/logout",
            "/api/accounts/linkedin/callback", "/api/accounts/wordpress/callback",
        )
        if request.url.path.startswith("/api/") and not public and not uid:
            return Response(json.dumps({"detail":"Sign in required."}), status_code=401, media_type="application/json")
        return await call_next(request)
    finally: current_user.reset(token)

def session_cookie(response: Response, sid: str):
    same_site = os.getenv("SESSION_COOKIE_SAMESITE", "lax").lower()
    response.set_cookie("bf_session", sid, httponly=True, secure=os.getenv("SESSION_COOKIE_SECURE", "false").lower()=="true", samesite=same_site, max_age=60*60*24*14, path="/")

def user_info(uid):
    row = q("SELECT email FROM users WHERE id=?", (uid,))
    return {"id":uid,"email":row[0][0]} if row else None

class Credentials(BaseModel):
    email: str
    password: str

@app.get("/api/auth/me")
def auth_me(): return {"user": user_info(current_user.get())}

@app.post("/api/auth/register")
def register(i: Credentials, response: Response):
    email = i.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email): raise HTTPException(400,"Enter a valid email address.")
    if len(i.password) < 12: raise HTTPException(400,"Password must be at least 12 characters.")
    uid = uuid.uuid4().hex; salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", i.password.encode(), salt, 310000)
    try:
        with lock, sqlite3.connect(DB) as c: c.execute("INSERT INTO users VALUES(?,?,?,?)", (uid,email,salt.hex()+":"+digest.hex(),datetime.utcnow().isoformat()))
    except sqlite3.IntegrityError: raise HTTPException(409,"An account with this email already exists.")
    sid = secrets.token_urlsafe(32)
    with lock, sqlite3.connect(DB) as c: c.execute("INSERT INTO sessions VALUES(?,?,?)",(sid,uid,__import__("time").time()+60*60*24*14))
    session_cookie(response,sid); return {"user":user_info(uid)}

@app.post("/api/auth/login")
def login(i: Credentials, response: Response):
    email=i.email.strip().lower(); row=q("SELECT id,password_hash FROM users WHERE email=?",(email,))
    if not row: raise HTTPException(401,"Email or password is incorrect.")
    uid, stored=row[0]; salt, expected=stored.split(":",1)
    actual=hashlib.pbkdf2_hmac("sha256",i.password.encode(),bytes.fromhex(salt),310000).hex()
    if not hmac.compare_digest(actual,expected): raise HTTPException(401,"Email or password is incorrect.")
    sid=secrets.token_urlsafe(32)
    with lock, sqlite3.connect(DB) as c: c.execute("INSERT INTO sessions VALUES(?,?,?)",(sid,uid,__import__("time").time()+60*60*24*14))
    session_cookie(response,sid); return {"user":user_info(uid)}

@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    sid=request.cookies.get("bf_session")
    if sid:
        with lock, sqlite3.connect(DB) as c: c.execute("DELETE FROM sessions WHERE id=?",(sid,))
    response.delete_cookie("bf_session",path="/"); return {"ok":True}

class Brief(BaseModel):
    brand_name: str; product: str; audience: str; industry: str; goal: str; tone: str; description: str
    campaign: str = ""; website: str = ""; key_message: str = ""; avoid: str = ""; colors: str = ""
    platforms: list[str] = A.PLATFORMS; logo: str = ""; product_image: str = ""

@app.get("/api/status")
def status(): return {"engine": A.engine_name(), "llm": A.provider(), "voice": bool(os.getenv("GEMINI_API_KEY")), "images": bool(os.getenv("GEMINI_API_KEY")), "video": True, "video_mode": "free_storyboard_renderer",
    "ai_video": bool(os.getenv("GEMINI_API_KEY")), "ai_video_model": os.getenv("GEMINI_VIDEO_MODEL", A.VIDEO_MODEL_DEFAULT), "public_media": bool(os.getenv("PUBLIC_BASE_URL"))}

@app.get("/api/accounts")
def accounts():
    providers = {
        "instagram": (("INSTAGRAM_CLIENT_ID", "INSTAGRAM_CLIENT_SECRET"), "INSTAGRAM_REDIRECT_URI"),
        "linkedin": (("LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"), "LINKEDIN_REDIRECT_URI"),
        "x": (("X_CLIENT_ID", "X_CLIENT_SECRET"), "X_REDIRECT_URI"),
        "wordpress": (("WORDPRESS_CLIENT_ID", "WORDPRESS_CLIENT_SECRET"), "WORDPRESS_REDIRECT_URI"),
    }
    configured = {
        p: all(os.getenv(k) for k in (keys if isinstance(keys, tuple) else (keys,)))
        for p, (keys, _) in providers.items()
    }
    uid=current_user.get(); xrow=q("SELECT username FROM x_accounts WHERE user_id=?",(uid,))
    linked_row=q("SELECT account_name FROM social_accounts WHERE platform='linkedin' AND user_id=?",(uid,))
    wordpress_row=q("SELECT account_name FROM social_accounts WHERE platform='wordpress' AND user_id=?",(uid,))
    instagram_row=q("SELECT account_name FROM social_accounts WHERE platform='instagram' AND user_id=?",(uid,))
    encryption_ready=bool(os.getenv("TOKEN_ENCRYPTION_KEY"))
    x_ready=configured["x"] and bool(os.getenv("X_REDIRECT_URI")) and encryption_ready
    linkedin_ready=configured["linkedin"] and bool(os.getenv("LINKEDIN_REDIRECT_URI")) and encryption_ready
    wordpress_ready=configured["wordpress"] and bool(os.getenv("WORDPRESS_REDIRECT_URI")) and encryption_ready
    instagram_ready=configured["instagram"] and bool(os.getenv("INSTAGRAM_REDIRECT_URI")) and encryption_ready
    ready={"linkedin":linkedin_ready,"x":x_ready,"wordpress":wordpress_ready,"instagram":instagram_ready}
    rows={"linkedin":linked_row,"x":xrow,"wordpress":wordpress_row,"instagram":instagram_row}
    result=[]
    for p in providers:
        row=rows.get(p)
        connected=bool(row)
        result.append({"platform":p,"connected":connected,"authorization":"Authorized" if connected else "Not connected",
            "account_name":(("@"+row[0][0]) if p in ("x","instagram") else row[0][0]) if connected else None,
            "oauth_configured":configured[p],
            "authorization_available":ready.get(p,False),
            "unavailable_reason":None if ready.get(p) else "OAuth credentials, redirect URI, or token encryption key are not configured.",
            "publish_note":"Set PUBLIC_BASE_URL to a public HTTPS address for this backend so Instagram can fetch your media." if p=="instagram" and not os.getenv("PUBLIC_BASE_URL") else None})
    return {"mode":"live","accounts":result}

def token_cipher():
    key=os.getenv("TOKEN_ENCRYPTION_KEY")
    if not key: raise HTTPException(503,"Set TOKEN_ENCRYPTION_KEY on the backend before connecting social accounts.")
    try: return Fernet(key.encode())
    except Exception: raise HTTPException(503,"TOKEN_ENCRYPTION_KEY must be a valid Fernet key.")

def x_redirect_uri():
    value=os.getenv("X_REDIRECT_URI")
    if not value: raise HTTPException(503,"Set X_REDIRECT_URI on the backend.")
    return value

def frontend_redirect(status):
    base=os.getenv("FRONTEND_URL") or os.getenv("CORS_ORIGINS","http://localhost:3000").split(",")[0].strip()
    from urllib.parse import urlencode
    return RedirectResponse(base.rstrip("/")+"/?"+urlencode({"oauth":status}),status_code=303)

def social_redirect_uri(provider):
    value=os.getenv(f"{provider.upper()}_REDIRECT_URI")
    if not value: raise HTTPException(503,f"Set {provider.upper()}_REDIRECT_URI on the backend.")
    return value

def start_social_oauth(provider, authorization_url):
    state=secrets.token_urlsafe(32); uid=current_user.get()
    with lock,sqlite3.connect(DB) as c:
        c.execute("DELETE FROM social_oauth_states WHERE expires<?",(__import__("time").time(),))
        c.execute("INSERT INTO social_oauth_states VALUES(?,?,?,?)",(state,uid,provider,__import__("time").time()+600))
    return RedirectResponse(authorization_url(state),status_code=302)

def consume_social_oauth_state(provider,state):
    with lock,sqlite3.connect(DB) as c:
        row=c.execute(
            "SELECT user_id FROM social_oauth_states WHERE state=? AND provider=? AND expires>?",
            (state,provider,__import__("time").time()),
        ).fetchone()
        if not row: return None
        c.execute("DELETE FROM social_oauth_states WHERE state=?",(state,))
        return row[0]

def save_social_account(platform,uid,account_id,account_name,token):
    cipher=token_cipher()
    expires=__import__("time").time()+int(token["expires_in"]) if token.get("expires_in") else 0
    refresh=token.get("refresh_token","")
    with lock,sqlite3.connect(DB) as c:
        c.execute("INSERT INTO social_accounts VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(platform,user_id) DO UPDATE SET account_id=excluded.account_id,account_name=excluded.account_name,access_enc=excluded.access_enc,refresh_enc=excluded.refresh_enc,expires=excluded.expires,created=excluded.created",
            (platform,uid,str(account_id),account_name,cipher.encrypt(token["access_token"].encode()).decode(),
             cipher.encrypt(refresh.encode()).decode() if refresh else "",expires,datetime.utcnow().isoformat()))

def social_access_token(platform,uid):
    row=q("SELECT access_enc,refresh_enc,expires FROM social_accounts WHERE platform=? AND user_id=?",(platform,uid))
    if not row: raise HTTPException(409,f"Connect your {platform.title()} account first.")
    access_enc,refresh_enc,expires=row[0]
    now=__import__("time").time()
    if platform=="instagram" and expires and now<expires<now+7*86400:
        # Long-lived Instagram tokens last ~60 days; renew them in their last week.
        try:
            current=token_cipher().decrypt(access_enc.encode()).decode(); renewed=Instagram.refresh_token(current)
            row2=q("SELECT account_id,account_name FROM social_accounts WHERE platform='instagram' AND user_id=?",(uid,))[0]
            save_social_account("instagram",uid,row2[0],row2[1],renewed); return renewed["access_token"]
        except Exception:
            logging.exception("Instagram token refresh failed; using the current token")
    if not expires or expires>now+90:
        return token_cipher().decrypt(access_enc.encode()).decode()
    if platform=="linkedin" and refresh_enc:
        try:
            refresh=token_cipher().decrypt(refresh_enc.encode()).decode()
            renewed=LinkedIn.refresh_token(refresh)
            renewed.setdefault("refresh_token",refresh)
            save_social_account(platform,uid,
                q("SELECT account_id FROM social_accounts WHERE platform=? AND user_id=?",(platform,uid))[0][0],
                q("SELECT account_name FROM social_accounts WHERE platform=? AND user_id=?",(platform,uid))[0][0],
                renewed)
            return renewed["access_token"]
        except Exception as error:
            logging.exception("LinkedIn token refresh failed")
            raise HTTPException(401,"LinkedIn authorization expired. Reconnect your account.") from error
    raise HTTPException(401,f"{platform.title()} authorization expired. Reconnect your account.")

@app.get("/api/accounts/linkedin/connect")
def connect_linkedin():
    if not all(os.getenv(k) for k in ("LINKEDIN_CLIENT_ID","LINKEDIN_CLIENT_SECRET")):
        raise HTTPException(503,"Set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET on the backend.")
    token_cipher(); redirect=social_redirect_uri("linkedin")
    return start_social_oauth("linkedin",lambda state: LinkedIn.authorization_url(os.environ["LINKEDIN_CLIENT_ID"],redirect,state))

@app.get("/api/accounts/linkedin/callback")
def linkedin_callback(code: Optional[str]=None,state: Optional[str]=None,error: Optional[str]=None):
    if error or not code or not state: return frontend_redirect("linkedin_error")
    uid=consume_social_oauth_state("linkedin",state)
    if not uid: return frontend_redirect("linkedin_state_error")
    try:
        token=LinkedIn.exchange_code(code,social_redirect_uri("linkedin"))
        member=LinkedIn.member_info(token["access_token"])
        if not member.get("sub"): raise RuntimeError("LinkedIn did not return the authorized member identity.")
        name=member.get("name") or member.get("given_name") or str(member["sub"])
        save_social_account("linkedin",uid,member["sub"],name,token)
        return frontend_redirect("linkedin_connected")
    except Exception as error:
        logging.exception("LinkedIn OAuth callback failed")
        return frontend_redirect("linkedin_error")

@app.get("/api/accounts/linkedin/organizations")
def linkedin_organizations():
    access=social_access_token("linkedin",current_user.get())
    try: return {"organizations":LinkedIn.organizations(access)}
    except Exception as error:
        raise HTTPException(502,f"Could not load LinkedIn organization pages: {error}") from error

@app.delete("/api/accounts/linkedin")
def disconnect_linkedin():
    with lock,sqlite3.connect(DB) as c: c.execute("DELETE FROM social_accounts WHERE platform='linkedin' AND user_id=?",(current_user.get(),))
    return {"ok":True}

@app.get("/api/accounts/wordpress/connect")
def connect_wordpress():
    if not all(os.getenv(k) for k in ("WORDPRESS_CLIENT_ID","WORDPRESS_CLIENT_SECRET")):
        raise HTTPException(503,"Set WORDPRESS_CLIENT_ID and WORDPRESS_CLIENT_SECRET on the backend.")
    token_cipher(); redirect=social_redirect_uri("wordpress")
    return start_social_oauth("wordpress",lambda state: WordPress.authorization_url(os.environ["WORDPRESS_CLIENT_ID"],redirect,state))

@app.get("/api/accounts/wordpress/callback")
def wordpress_callback(code: Optional[str]=None,state: Optional[str]=None,error: Optional[str]=None):
    if error or not code or not state: return frontend_redirect("wordpress_error")
    uid=consume_social_oauth_state("wordpress",state)
    if not uid: return frontend_redirect("wordpress_state_error")
    try:
        token=WordPress.exchange_code(code,social_redirect_uri("wordpress"))
        access=token.get("access_token")
        if not access: raise RuntimeError("WordPress.com did not return an access token.")
        account=WordPress.user_info(access)
        account_id=account.get("ID") or token.get("user_id")
        if not account_id: raise RuntimeError("WordPress.com did not return the authorized account identity.")
        name=account.get("username") or account.get("display_name") or str(account_id)
        save_social_account("wordpress",uid,account_id,name,token)
        return frontend_redirect("wordpress_connected")
    except Exception as error:
        logging.exception("WordPress.com OAuth callback failed")
        return frontend_redirect("wordpress_error")

@app.get("/api/accounts/wordpress/sites")
def wordpress_sites():
    access=social_access_token("wordpress",current_user.get())
    try: return {"sites":WordPress.sites(access)}
    except Exception as error:
        raise HTTPException(502,f"Could not load WordPress.com sites: {error}") from error

@app.delete("/api/accounts/wordpress")
def disconnect_wordpress():
    with lock,sqlite3.connect(DB) as c: c.execute("DELETE FROM social_accounts WHERE platform='wordpress' AND user_id=?",(current_user.get(),))
    return {"ok":True}

@app.get("/api/accounts/instagram/connect")
def connect_instagram():
    if not all(os.getenv(k) for k in ("INSTAGRAM_CLIENT_ID","INSTAGRAM_CLIENT_SECRET")):
        raise HTTPException(503,"Set INSTAGRAM_CLIENT_ID and INSTAGRAM_CLIENT_SECRET on the backend.")
    token_cipher(); redirect=social_redirect_uri("instagram")
    return start_social_oauth("instagram",lambda state: Instagram.authorization_url(os.environ["INSTAGRAM_CLIENT_ID"],redirect,state))

@app.get("/api/accounts/instagram/callback")
def instagram_callback(code: Optional[str]=None,state: Optional[str]=None,error: Optional[str]=None):
    if error or not code or not state: return frontend_redirect("instagram_error")
    if not consume_social_oauth_state("instagram",state): return frontend_redirect("instagram_state_error")
    try:
        token=Instagram.exchange_code(code,social_redirect_uri("instagram"))
        if not token.get("access_token"): raise RuntimeError("Instagram did not return a long-lived token.")
        who=Instagram.me(token["access_token"])
        if not who.get("user_id") or not who.get("username"): raise RuntimeError("Instagram did not return the authorized account identity.")
        save_social_account("instagram",current_user.get(),who["user_id"],who["username"],token)
        return frontend_redirect("instagram_connected")
    except Exception:
        logging.exception("Instagram OAuth callback failed")
        return frontend_redirect("instagram_error")

@app.delete("/api/accounts/instagram")
def disconnect_instagram():
    with lock,sqlite3.connect(DB) as c: c.execute("DELETE FROM social_accounts WHERE platform='instagram' AND user_id=?",(current_user.get(),))
    return {"ok":True}

@app.get("/api/accounts/x/connect")
def connect_x():
    if not os.getenv("X_CLIENT_ID"): raise HTTPException(503,"Set X_CLIENT_ID on the backend.")
    token_cipher(); redirect=x_redirect_uri(); uid=current_user.get()
    state=secrets.token_urlsafe(32); verifier=secrets.token_urlsafe(64)
    challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    with lock, sqlite3.connect(DB) as c:
        c.execute("DELETE FROM oauth_states WHERE expires<?",(__import__("time").time(),))
        c.execute("INSERT INTO oauth_states VALUES(?,?,?,?)",(state,uid,verifier,__import__("time").time()+600))
    return RedirectResponse(X.oauth_authorize_url(os.environ["X_CLIENT_ID"],redirect,state,challenge),status_code=302)

@app.get("/api/accounts/x/callback")
def x_callback(code: Optional[str]=None,state: Optional[str]=None,error: Optional[str]=None):
    uid=current_user.get()
    if error or not code or not state: return frontend_redirect("x_error")
    row=q("SELECT verifier FROM oauth_states WHERE state=? AND user_id=? AND expires>?",(state,uid,__import__("time").time()))
    if not row: return frontend_redirect("x_state_error")
    with lock,sqlite3.connect(DB) as c: c.execute("DELETE FROM oauth_states WHERE state=?",(state,))
    try:
        redirect=x_redirect_uri(); token=X.exchange_code(code,row[0][0],redirect)
        access=token["access_token"]; who=X.user_me(access); cipher=token_cipher()
        if not who.get("id") or not who.get("username"): raise RuntimeError("X did not return the authorized account identity.")
        refresh=token.get("refresh_token",""); expires=__import__("time").time()+int(token.get("expires_in",7200))
        with lock,sqlite3.connect(DB) as c:
            c.execute("INSERT INTO x_accounts VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET x_user_id=excluded.x_user_id,username=excluded.username,access_enc=excluded.access_enc,refresh_enc=excluded.refresh_enc,expires=excluded.expires,created=excluded.created",
                (uid,who["id"],who["username"],cipher.encrypt(access.encode()).decode(),cipher.encrypt(refresh.encode()).decode() if refresh else "",expires,datetime.utcnow().isoformat()))
        return frontend_redirect("x_connected")
    except Exception:
        return frontend_redirect("x_error")

@app.delete("/api/accounts/x")
def disconnect_x():
    uid=current_user.get(); row=q("SELECT refresh_enc FROM x_accounts WHERE user_id=?",(uid,))
    if row and row[0][0]:
        try: X.revoke_token(token_cipher().decrypt(row[0][0].encode()).decode(),os.getenv("X_CLIENT_ID",""),os.getenv("X_CLIENT_SECRET",""))
        except Exception: pass
    with lock,sqlite3.connect(DB) as c: c.execute("DELETE FROM x_accounts WHERE user_id=?",(uid,))
    return {"ok":True}

def x_access_token(uid):
    row=q("SELECT access_enc,refresh_enc,expires FROM x_accounts WHERE user_id=?",(uid,))
    if not row: raise HTTPException(409,"Connect your X account first.")
    cipher=token_cipher(); access_enc,refresh_enc,expires=row[0]
    if expires>__import__("time").time()+90: return cipher.decrypt(access_enc.encode()).decode()
    if not refresh_enc: raise HTTPException(401,"X authorization expired. Reconnect your account.")
    try:
        old_refresh=cipher.decrypt(refresh_enc.encode()).decode(); renewed=X.refresh_token(old_refresh)
        access=renewed["access_token"]; refresh=renewed.get("refresh_token",old_refresh)
        with lock,sqlite3.connect(DB) as c:
            c.execute("UPDATE x_accounts SET access_enc=?,refresh_enc=?,expires=? WHERE user_id=?",
                (cipher.encrypt(access.encode()).decode(),cipher.encrypt(refresh.encode()).decode(),__import__("time").time()+int(renewed.get("expires_in",7200)),uid))
        return access
    except Exception: raise HTTPException(401,"Could not refresh X authorization. Reconnect your account.")

class XPublishIn(BaseModel):
    text: Optional[str] = None

@app.post("/api/publishing/x/{aid}")
def publish_to_x(aid: str, request: XPublishIn):
    uid=current_user.get(); asset=get("asset",aid)
    if not asset.get("approved"): raise HTTPException(400,"Approve this asset before publishing.")
    text=(request.text if request.text is not None else asset.get("text","")).strip()
    if not text: raise HTTPException(400,"X posts need text.")
    video_path=None
    if asset.get("platform")=="reels" and asset.get("video"):
        video_path=f"{DATA}/media/{os.path.basename(asset['video'])}"
        if not os.path.isfile(video_path): raise HTTPException(404,"Generated Reel video file is missing.")
    access=x_access_token(uid)
    with lock,sqlite3.connect(DB,timeout=15) as c:
        prior=c.execute("SELECT status FROM x_publish_jobs WHERE user_id=? AND asset_id=?",(uid,aid)).fetchone()
        if prior and prior[0] in ("publishing","published","unknown"):
            raise HTTPException(409,"This asset already has an X publishing attempt. Duplicate posting is blocked.")
        c.execute("INSERT INTO x_publish_jobs(user_id,asset_id,status,post_id,url,created) VALUES(?,?,?,NULL,NULL,?) ON CONFLICT(user_id,asset_id) DO UPDATE SET status='publishing',post_id=NULL,url=NULL,created=excluded.created",
            (uid,aid,"publishing",datetime.utcnow().isoformat()))
    try:
        result=X.create_post(access,text,video_path); post_id=str((result.get("data") or {}).get("id") or "")
        if not post_id: raise RuntimeError("X did not return a post ID; the result could not be confirmed.")
        row=q("SELECT username FROM x_accounts WHERE user_id=?",(uid,)); handle=row[0][0] if row else "i"
        url=f"https://x.com/{handle}/status/{post_id}"; created=datetime.utcnow().isoformat()
        record={"id":uuid.uuid4().hex[:12],"asset_id":aid,"content":text,"platform":"x","account":"@"+handle,
            "status":"Published","demo":False,"created":created,"url":url,"post_id":post_id}
        with lock,sqlite3.connect(DB,timeout=15) as c: c.execute("UPDATE x_publish_jobs SET status='published',post_id=?,url=?,created=? WHERE user_id=? AND asset_id=?",(post_id,url,created,uid,aid))
        put("publish",record["id"],record); return record
    except Exception as e:
        with lock,sqlite3.connect(DB,timeout=15) as c: c.execute("UPDATE x_publish_jobs SET status='unknown' WHERE user_id=? AND asset_id=?",(uid,aid))
        raise HTTPException(502,f"X did not confirm the publishing result. Duplicate retries are blocked for safety. Details: {e}")

@app.get("/api/publishing/history")
def publishing_history(): return listing("publish")

class SocialPublishIn(BaseModel):
    text: Optional[str] = None
    title: Optional[str] = None
    target_type: Optional[str] = None
    target_id: Optional[str] = None

def begin_social_publish(platform,uid,aid,target_id):
    now=datetime.utcnow().isoformat()
    with lock,sqlite3.connect(DB,timeout=15) as c:
        prior=c.execute("SELECT status FROM social_publish_jobs WHERE platform=? AND user_id=? AND asset_id=? AND target_id=?",(platform,uid,aid,target_id)).fetchone()
        if prior and prior[0] in ("publishing","published","unknown"):
            raise HTTPException(409,"This content already has a publishing attempt for that destination. Duplicate publishing is blocked.")
        c.execute("INSERT INTO social_publish_jobs VALUES(?,?,?,?,?,NULL,NULL,?) ON CONFLICT(platform,user_id,asset_id,target_id) DO UPDATE SET status='publishing',post_id=NULL,url=NULL,created=excluded.created",
            (platform,uid,aid,target_id,"publishing",now))

def save_social_publish(platform,uid,aid,target_id,post_id,url,account,content):
    created=datetime.utcnow().isoformat()
    record={"id":uuid.uuid4().hex[:12],"asset_id":aid,"content":content,"platform":platform,
        "account":account,"status":"Published","demo":False,"created":created,"url":url,"post_id":post_id}
    with lock,sqlite3.connect(DB,timeout=15) as c:
        c.execute("UPDATE social_publish_jobs SET status='published',post_id=?,url=?,created=? WHERE platform=? AND user_id=? AND asset_id=? AND target_id=?",
            (post_id,url,created,platform,uid,aid,target_id))
    put("publish",record["id"],record)
    return record

def fail_social_publish(platform,uid,aid,target_id,error):
    with lock,sqlite3.connect(DB,timeout=15) as c:
        c.execute("UPDATE social_publish_jobs SET status='unknown' WHERE platform=? AND user_id=? AND asset_id=? AND target_id=?",
            (platform,uid,aid,target_id))
    logging.error("%s publishing failed",platform.title(),exc_info=(type(error),error,error.__traceback__))
    raise HTTPException(502,f"{platform.title()} did not confirm the publishing result. Duplicate retries are blocked for safety. Details: {error}") from error

@app.post("/api/publishing/linkedin/{aid}")
def publish_to_linkedin(aid: str, request: SocialPublishIn):
    uid=current_user.get(); asset=get("asset",aid)
    if not asset.get("approved"): raise HTTPException(400,"Approve this asset before publishing.")
    text=(request.text if request.text is not None else asset.get("text","")).strip()
    if not text: raise HTTPException(400,"LinkedIn posts need text.")
    if request.target_type not in ("member","organization"):
        raise HTTPException(400,"Choose a LinkedIn profile or organization page.")
    account=q("SELECT account_id,account_name FROM social_accounts WHERE platform='linkedin' AND user_id=?",(uid,))
    if not account: raise HTTPException(409,"Connect your LinkedIn account first.")
    access=social_access_token("linkedin",uid)
    if request.target_type=="member":
        target_id=f"urn:li:person:{account[0][0]}"
        account_name=account[0][1]
    else:
        if not request.target_id: raise HTTPException(400,"Choose an organization page.")
        try: organizations_=LinkedIn.organizations(access)
        except Exception as error: raise HTTPException(502,f"Could not verify LinkedIn organization access: {error}") from error
        matching=next((org for org in organizations_ if org["id"]==request.target_id),None)
        if not matching: raise HTTPException(403,"Your LinkedIn account is not an administrator of that organization.")
        target_id=matching["id"]; account_name=matching["name"]
    begin_social_publish("linkedin",uid,aid,target_id)
    try:
        post_id=LinkedIn.create_post(access,target_id,text)
        url="https://www.linkedin.com/feed/update/"+post_id
        return save_social_publish("linkedin",uid,aid,target_id,post_id,url,account_name,text)
    except Exception as error:
        fail_social_publish("linkedin",uid,aid,target_id,error)

@app.post("/api/publishing/wordpress/{aid}")
def publish_to_wordpress(aid: str, request: SocialPublishIn):
    uid=current_user.get(); asset=get("asset",aid)
    if not asset.get("approved"): raise HTTPException(400,"Approve this asset before publishing.")
    text=(request.text if request.text is not None else asset.get("text","")).strip()
    if not text: raise HTTPException(400,"WordPress posts need content.")
    if not request.target_id: raise HTTPException(400,"Choose a WordPress.com site.")
    account=q("SELECT account_name FROM social_accounts WHERE platform='wordpress' AND user_id=?",(uid,))
    if not account: raise HTTPException(409,"Connect your WordPress.com account first.")
    title=(request.title or f"{asset.get('platform','BrandForge').title()} — BrandForge").strip()
    if not title: raise HTTPException(400,"WordPress posts need a title.")
    access=social_access_token("wordpress",uid)
    try: sites_=WordPress.sites(access)
    except Exception as error: raise HTTPException(502,f"Could not verify WordPress.com site access: {error}") from error
    site=next((item for item in sites_ if item["id"]==request.target_id),None)
    if not site: raise HTTPException(403,"That site is not available to your WordPress.com account.")
    begin_social_publish("wordpress",uid,aid,site["id"])
    try:
        post_id,url=WordPress.publish_post(access,site["id"],title,text)
        return save_social_publish("wordpress",uid,aid,site["id"],post_id,url,site["name"],text)
    except Exception as error:
        fail_social_publish("wordpress",uid,aid,site["id"],error)

# ---- Public, signed, short-lived media links (Instagram downloads media itself, without our session cookie) ----
def _media_signature(name, expires):
    secret=hashlib.sha256(("bf-media:"+(os.getenv("TOKEN_ENCRYPTION_KEY") or "")).encode()).digest()
    return hmac.new(secret,f"{name}:{expires}".encode(),hashlib.sha256).hexdigest()

def public_media_url(name, ttl=3600):
    base=(os.getenv("PUBLIC_BASE_URL") or "").rstrip("/")
    if not base.startswith("https://"):
        raise HTTPException(503,"Set PUBLIC_BASE_URL to the public HTTPS address of this backend (for example your Render URL or a tunnel) so Instagram can download your media.")
    name=os.path.basename(name); expires=int(__import__("time").time())+ttl
    return f"{base}/public/media/{name}?expires={expires}&sig={_media_signature(name,expires)}"

@app.get("/public/media/{name}")
def public_media(name: str, expires: int, sig: str):
    name=os.path.basename(name)
    if not os.getenv("TOKEN_ENCRYPTION_KEY") or expires<__import__("time").time() or not hmac.compare_digest(sig,_media_signature(name,expires)):
        raise HTTPException(403,"This media link is invalid or has expired.")
    return media(name)

def instagram_jpeg(path):
    """Instagram accepts JPEG images only; convert generated PNG/WebP slides once and reuse."""
    if path.lower().endswith((".jpg",".jpeg")): return os.path.basename(path)
    jpg=os.path.splitext(path)[0]+".ig.jpg"
    if not os.path.exists(jpg):
        from PIL import Image as PILImage
        with PILImage.open(path) as im: im.convert("RGB").save(jpg,"JPEG",quality=92)
    return os.path.basename(jpg)

def instagram_caption(text):
    """Carousel and Reel scripts end with a CAPTION: block; post that rather than the whole script."""
    marker=text.rfind("CAPTION:")
    return (text[marker+len("CAPTION:"):] if marker>=0 else text).strip()

@app.post("/api/publishing/instagram/{aid}")
def publish_to_instagram(aid: str, request: SocialPublishIn):
    uid=current_user.get(); asset=get("asset",aid)
    if not asset.get("approved"): raise HTTPException(400,"Approve this asset before publishing.")
    account=q("SELECT account_id,account_name FROM social_accounts WHERE platform='instagram' AND user_id=?",(uid,))
    if not account: raise HTTPException(409,"Connect your Instagram account first.")
    caption=instagram_caption(request.text if request.text is not None else asset.get("text",""))
    video_url=None; image_urls=[]; ai_generated=False
    if asset.get("video"):
        path=f"{DATA}/media/{os.path.basename(asset['video'])}"
        if not os.path.isfile(path): raise HTTPException(404,"The Reel video file is missing; render it again.")
        video_url=public_media_url(path); ai_generated=(asset.get("video_versions") or [{}])[-1].get("mode","").startswith("ai")
    else:
        for slide in (asset.get("meta") or {}).get("slides",[]):
            if slide.get("image"):
                path=f"{DATA}/media/{os.path.basename(slide['image'])}"
                if os.path.isfile(path): image_urls.append(public_media_url(instagram_jpeg(path)))
    if not video_url and not image_urls:
        raise HTTPException(400,"Instagram needs an image or video. Generate the carousel images or render the Reel video first.")
    access=social_access_token("instagram",uid)
    target_id=account[0][0]
    begin_social_publish("instagram",uid,aid,target_id)
    try:
        media_id,url=Instagram.publish(access,target_id,caption,image_urls=image_urls,video_url=video_url,ai_generated=ai_generated)
        return save_social_publish("instagram",uid,aid,target_id,media_id,url,"@"+account[0][1],caption)
    except Exception as error:
        fail_social_publish("instagram",uid,aid,target_id,error)

@app.post("/api/publish/{aid}")
def demo_publish(aid: str, request: dict):
    asset = get("asset", aid)
    if not asset.get("approved"): raise HTTPException(400, "Approve this asset before publishing.")
    platform = request.get("platform")
    if platform not in ("instagram", "linkedin", "wordpress", "x"): raise HTTPException(400, "Unsupported destination.")
    record = {"id": uuid.uuid4().hex[:12], "asset_id": aid, "content": asset["text"], "platform": platform,
              "account": "No live account connected", "status": "DEMO — simulated", "demo": True,
              "created": datetime.utcnow().isoformat(), "url": None}
    put("publish", record["id"], record); return record

@app.post("/api/brand/analyze")
def analyze(b: Brief):
    kit = A.brand_analyzer(b.model_dump()); bid = uuid.uuid4().hex[:10]
    brand = {"id": bid, "brief": b.model_dump(), "kit": kit, "approved": False, "engine": A.engine_name(), "created": datetime.utcnow().isoformat()}
    put("brand", bid, brand); return brand

@app.get("/api/brands")
def brands(): return listing("brand")  # brand memory, reusable for future campaigns

@app.put("/api/brand/{bid}/kit")
def edit_kit(bid: str, kit: dict):
    br = get("brand", bid); br["kit"].update(kit); br["approved"] = False
    br["updated"] = datetime.utcnow().isoformat(); put("brand", bid, br)
    for cam in listing("campaign", bid):
        mark_campaign_review(cam, "Brand kit changed")
    return br

def mark_campaign_review(cam, reason):
    cam["review_reason"] = reason
    for asset in listing("asset", cam["id"]):
        asset["status"] = "needs_review"; asset["approved"] = False
        put("asset", asset["id"], asset, cam["id"])
    put("campaign", cam["id"], cam, cam["brand_id"])

@app.put("/api/brand/{bid}")
def edit_brand(bid: str, brief: dict):
    br = get("brand", bid); changed = brief != br["brief"]
    br["brief"].update(brief)
    if changed:
        br["approved"] = False
        for cam in listing("campaign", bid): mark_campaign_review(cam, "Brand brief changed")
    put("brand", bid, br); return br

@app.post("/api/brand/{bid}/approve")
def approve_brand(bid: str):
    br = get("brand", bid); br["approved"] = True; put("brand", bid, br); return br

class CampaignIn(BaseModel):
    brand_id: str

@app.post("/api/campaign/create")
def create_campaign(i: CampaignIn):
    br = get("brand", i.brand_id)
    if not br["approved"]: raise HTTPException(400, "Approve the Brand Kit first.")
    plan = A.campaign_planner(br["kit"], br["brief"], [p for p in br["brief"]["platforms"] if p in A.PLATFORMS] or A.PLATFORMS)
    cid = uuid.uuid4().hex[:10]
    cam = {"id": cid, "brand_id": i.brand_id, "plan": plan, "ctx": A.make_ctx(br["kit"], plan), "status": "planned",
           "steps": {"brand": "done", "plan": "done"}, "engine": A.engine_name(), "created": datetime.utcnow().isoformat()}
    put("campaign", cid, cam, i.brand_id); return cam

def run_asset(aid, uid):
    user_token = current_user.set(uid)
    try: a = get("asset", aid); cam = get("campaign", a["campaign_id"])
    except HTTPException: current_user.reset(user_token); return  # asset was replaced by a newer run
    try:
        text, meta, eng = A.generate_asset(a["platform"], cam["ctx"], cam["plan"])
        a.update(text=text, meta=meta, engine=eng, critic=A.critic(a["platform"], text, cam["ctx"]), status="ready", versions=[{"text": text, "label": "Original", "at": datetime.utcnow().isoformat()}])
    except Exception as e:
        a.update(status="error", error=str(e))
    put("asset", aid, a, a["campaign_id"])
    current_user.reset(user_token)

@app.post("/api/campaign/generate")
def generate(i: CampaignIn):  # here brand_id field carries the campaign id
    uid = current_user.get(); cam = get("campaign", i.brand_id)
    started = cam.get("generating_started") or 0
    if cam.get("status") == "generating" and __import__("time").time() - started < 600:  # older runs were interrupted (e.g. a restart)
        raise HTTPException(409, "This campaign is already being written. Wait for it to finish.")
    cam["status"] = "generating"; cam["generating_started"] = __import__("time").time(); cam.pop("review_reason", None); put("campaign", cam["id"], cam, cam["brand_id"])
    with lock, sqlite3.connect(DB, timeout=15) as c:  # replace the previous set of assets instead of piling up duplicates
        c.execute("DELETE FROM docs WHERE kind='asset' AND parent=? AND user_id=?", (cam["id"], uid))
    ids = []
    for p in [x["platform"] for x in cam["plan"]["platforms"]]:
        fmt = A.PLAN_FORMATS[p]; aid = uuid.uuid4().hex[:10]; ids.append(aid)
        put("asset", aid, {"id": aid, "campaign_id": cam["id"], "platform": p, "format": fmt[0], "ratio": fmt[1], "summary": fmt[2], "status": "generating", "text": "", "meta": {}, "critic": None, "versions": [], "approved": False}, cam["id"])
    def finish():
        user_token = current_user.set(uid)
        try: list(pool.map(lambda aid: run_asset(aid, uid), ids))
        except Exception: logging.exception("Campaign generation failed")
        finally:
            c = get("campaign", cam["id"]); c["status"] = "ready"; put("campaign", c["id"], c, c["brand_id"])
            current_user.reset(user_token)
    threading.Thread(target=finish, daemon=True).start()
    return {"started": ids}

@app.put("/api/campaign/{cid}")
def edit_campaign(cid: str, plan: dict):
    cam = get("campaign", cid)
    if plan != cam["plan"]:
        cam["plan"].update(plan)
        br = get("brand", cam["brand_id"])
        cam["ctx"] = A.make_ctx(br["kit"], cam["plan"])
        mark_campaign_review(cam, "Campaign strategy changed")
    put("campaign", cid, cam, cam["brand_id"]); return cam

@app.get("/api/campaigns")
def campaigns():  # dashboard summaries for the signed-in user, newest first
    out = []
    for c in listing("campaign"):
        items = listing("asset", c["id"])
        out.append({"id": c["id"], "brand_id": c["brand_id"], "name": c.get("plan", {}).get("name"), "brand": c.get("ctx", {}).get("brandName"),
                    "colors": c.get("ctx", {}).get("colors", []), "status": c.get("status"), "created": c.get("created"),
                    "assets": len(items), "approved": sum(1 for x in items if x.get("approved")), "needs_review": bool(c.get("review_reason"))})
    return sorted(out, key=lambda x: x["created"] or "", reverse=True)

@app.get("/api/campaign/{cid}")
def campaign(cid: str):
    c = get("campaign", cid); c["assets"] = listing("asset", cid); return c

@app.get("/api/campaign/{cid}/assets")
def assets(cid: str): return listing("asset", cid)

@app.post("/api/assets/{aid}/images")
def generate_asset_images(aid: str):
    a = get("asset", aid)
    if a["platform"] != "instagram": raise HTTPException(400, "Image generation is currently available for Instagram carousel assets.")
    if not os.getenv("GEMINI_API_KEY"): raise HTTPException(400, "Set GEMINI_API_KEY in backend/.env to generate images.")
    slides = (a.get("meta") or {}).get("slides", [])
    if not slides: raise HTTPException(400, "This asset has no slide image prompts. Regenerate it before creating images.")
    generated, errors = 0, []
    for index, slide in enumerate(slides):
        prompt = slide.get("image_prompt", "").strip()
        if not prompt:
            errors.append(f"Slide {index + 1}: missing image prompt")
            continue
        try:
            image, extension = A.generate_image(prompt + " Create a polished, brand-safe Instagram carousel visual. Do not render text or lettering in the image.", "4:5")
            filename = f"{aid}-slide-{index + 1}{extension}"
            with open(f"{DATA}/media/{filename}", "wb") as f: f.write(image)
            slide["image"] = f"/api/media/{filename}"
            generated += 1
            put("asset", aid, a, a["campaign_id"])
        except Exception as e:
            errors.append(f"Slide {index + 1}: {e}")
    if not generated and errors: raise HTTPException(502, "; ".join(errors))
    return {"generated": generated, "errors": errors, "asset": a}

class ReelVideoIn(BaseModel):
    audio_asset_id: Optional[str] = None
    mode: str = "storyboard"  # storyboard (free, local) | ai (Gemini video model, paid)

@app.post("/api/assets/{aid}/video")
def generate_reel_video(aid: str, request: ReelVideoIn = ReelVideoIn()):
    asset = get("asset", aid)
    if asset.get("platform") != "reels": raise HTTPException(400, "Video export is currently for Reel assets.")
    if asset.get("status") == "needs_review": raise HTTPException(400, "Review and approve the updated campaign before generating its video.")
    meta = asset.get("meta") or {}; scenes = meta.get("scenes") or []
    if not scenes: raise HTTPException(400, "This Reel has no storyboard scenes. Regenerate the Reel script first.")
    campaign = get("campaign", asset["campaign_id"])
    audio_path = None; audio_asset_id = request.audio_asset_id
    if audio_asset_id:
        audio_asset = get("asset", audio_asset_id)
        if audio_asset.get("platform") != "audio": raise HTTPException(400, "Choose a generated Audio Ad voiceover.")
        if audio_asset.get("campaign_id") != asset.get("campaign_id"): raise HTTPException(400, "Choose an Audio Ad from this campaign.")
        audio_url = audio_asset.get("audio")
        if not audio_url: raise HTTPException(400, "Generate the Audio Ad voiceover first. Open its editor and choose Generate voiceover.")
        audio_path = f"{DATA}/media/{os.path.basename(audio_url)}"
        if not os.path.isfile(audio_path): raise HTTPException(404,"The Audio Ad voiceover file is missing; generate it again.")
    if request.mode not in ("storyboard", "ai"): raise HTTPException(400, "Choose storyboard or ai video mode.")
    filename = f"{aid}-reel-{uuid.uuid4().hex[:8]}.mp4"; path = f"{DATA}/media/{filename}"
    if request.mode == "ai":
        if not os.getenv("GEMINI_API_KEY"): raise HTTPException(400, "Set GEMINI_API_KEY in backend/.env to generate AI video.")
        model = os.getenv("GEMINI_VIDEO_MODEL", A.VIDEO_MODEL_DEFAULT); mode_label = f"ai: {model}"
        raw = f"{DATA}/media/{aid}-ai-{uuid.uuid4().hex[:8]}.mp4"
        try:
            with open(raw, "wb") as f: f.write(A.generate_video(A.reel_video_prompt(campaign["ctx"], campaign["plan"], scenes), "9:16"))
            if audio_path: V.replace_audio(raw, audio_path, path); os.remove(raw)
            else: os.replace(raw, path)
        except Exception as e:
            for leftover in (raw, path):
                if os.path.exists(leftover): os.remove(leftover)
            raise HTTPException(502, f"Could not generate the AI video: {e}")
    else:
        mode_label = "free storyboard renderer"
        try:
            V.render_reel(campaign["ctx"].get("brandName", "BrandForge"), scenes, campaign["ctx"].get("colors", []), path, audio_path)
        except Exception as e:
            if os.path.exists(path): os.remove(path)
            raise HTTPException(502, f"Could not render this Reel video: {e}")
    asset.setdefault("video_versions", []).append({"url":f"/api/media/{filename}","created":datetime.utcnow().isoformat(),"mode":mode_label,"audio_asset_id":audio_asset_id})
    asset["video"] = f"/api/media/{filename}"; asset["approved"] = False
    put("asset", aid, asset, asset["campaign_id"])
    return {"video":asset["video"],"asset":asset,"mode":mode_label}

def ctx_of(a): return get("campaign", a["campaign_id"])

class RegenIn(BaseModel):
    instruction: str = ""

@app.post("/api/assets/{aid}/regenerate")
def regenerate(aid: str, i: RegenIn = RegenIn()):
    a = get("asset", aid); cam = ctx_of(a)
    fb = " ".join([i.instruction, (a.get("critic") or {}).get("improve", "")]).strip() or "Improve brand fit."
    text, meta, eng = A.generate_asset(a["platform"], cam["ctx"], cam["plan"], feedback=fb, previous=a["text"])
    old = a.get("critic") or {}; new = A.critic(a["platform"], text, cam["ctx"])
    label = f"Regenerated ({old['overall']} → {new['overall']})" if "overall" in old else f"Regenerated ({new['overall']})"
    a.setdefault("versions", []).append({"text": text, "label": label, "at": datetime.utcnow().isoformat()})
    a.update(text=text, meta=meta or a["meta"], critic=new, engine=eng, status="ready", approved=False); put("asset", aid, a, a["campaign_id"]); return a

class EditIn(BaseModel):
    text: str; label: str = "Manual edit"

@app.put("/api/assets/{aid}")
def edit(aid: str, i: EditIn):
    a = get("asset", aid); cam = ctx_of(a)
    a["versions"].append({"text": i.text, "label": i.label, "at": datetime.utcnow().isoformat()})
    a.update(text=i.text, critic=A.critic(a["platform"], i.text, cam["ctx"]), approved=False); put("asset", aid, a, a["campaign_id"]); return a

class RefineIn(BaseModel):
    mode: str  # shorter | engaging | genz | professional | cta

@app.post("/api/assets/{aid}/refine")  # returns a proposal only; nothing is overwritten until the user saves
def refine(aid: str, i: RefineIn):
    a = get("asset", aid)
    if i.mode not in ("shorter", "engaging", "genz", "professional", "cta"): raise HTTPException(400, "Unknown mode")
    text, eng = A.rewrite(a["text"], i.mode, ctx_of(a)["ctx"]); return {"text": text, "engine": eng}

@app.post("/api/assets/{aid}/restore/{idx}")
def restore(aid: str, idx: int):
    a = get("asset", aid)
    if not 0 <= idx < len(a.get("versions", [])): raise HTTPException(404, "That version does not exist.")
    v = a["versions"][idx]; return edit(aid, EditIn(text=v["text"], label=f"Restored: {v['label']}"))

@app.post("/api/assets/{aid}/approve")
def approve(aid: str):
    a = get("asset", aid)
    if a.get("status") in ("generating", "error"): raise HTTPException(400, "This piece isn't ready to approve yet.")
    a["approved"] = True
    if a.get("status") == "needs_review": a["status"] = "ready"  # approving is the review
    put("asset", aid, a, a["campaign_id"])
    cam = get("campaign", a["campaign_id"])
    if cam.get("review_reason") and not any(x.get("status") == "needs_review" for x in listing("asset", cam["id"])):
        cam.pop("review_reason"); put("campaign", cam["id"], cam, cam["brand_id"])
    return a

@app.post("/api/assets/{aid}/voiceover")
def voiceover(aid: str):
    a = get("asset", aid)
    try: audio = A.tts(a["text"])
    except Exception as e: return {"configured": True, "ok": False, "message": f"Voice provider error: {e}"}
    if audio is None: return {"configured": False, "ok": False, "message": "Voice generation is not configured. Showing voiceover script."}
    open(f"{DATA}/media/{aid}.wav", "wb").write(audio); a["audio"] = f"/api/media/{aid}.wav"; put("asset", aid, a, a["campaign_id"])
    return {"configured": True, "ok": True, "url": a["audio"]}

@app.get("/api/media/{name}")
def media(name: str):
    p = f"{DATA}/media/{os.path.basename(name)}"
    if not os.path.exists(p): raise HTTPException(404)
    media_type = mimetypes.guess_type(p)[0] or "application/octet-stream"
    return Response(open(p, "rb").read(), media_type=media_type)

def report(c, br, assets):
    L = [f"# {br['kit']['brandName']} — {c['plan']['name']}", "", f"Engine: {c['engine']} ({'AI provider' if c['engine'] != 'demo' else 'DEMO content, not from an external AI API'})", "",
         "## Strategy", *[f"- **{k}**: {v}" for k, v in c["plan"].items() if isinstance(v, str)], ""]
    for a in assets:
        cr = a.get("critic") or {}
        L += [f"## {a['platform'].title()} — {a['format']} (brand fit {cr.get('overall', '-')}/10, {'approved' if a['approved'] else a['status']})", "", a["text"], ""]
    return "\n".join(L)

@app.post("/api/export/{cid}")
def export(cid: str):
    c = get("campaign", cid); br = get("brand", c["brand_id"]); assets_ = listing("asset", cid); buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("campaign.json", json.dumps({"brand": br, "campaign": c, "assets": assets_}, indent=2))
        z.writestr("campaign-report.md", report(c, br, assets_))
        for a in assets_:
            z.writestr(f"copy/{a['platform']}.txt", a["text"])
            for i, s in enumerate((a.get("meta") or {}).get("slides", [])):
                z.writestr(f"visual-prompts/{a['platform']}-{i+1}.txt", s.get("image_prompt", ""))
                if s.get("image"):
                    image_name = os.path.basename(s["image"])
                    image_path = f"{DATA}/media/{image_name}"
                    extension = os.path.splitext(image_name)[1] or ".img"
                    if os.path.exists(image_path): z.write(image_path, f"images/{a['platform']}-{i+1}{extension}")
            for ext in ("wav", "mp3"):
                path = f"{DATA}/media/{a['id']}.{ext}"
                if os.path.exists(path): z.write(path, f"audio/{a['platform']}.{ext}")
            if a.get("video"):
                path = f"{DATA}/media/{os.path.basename(a['video'])}"
                if os.path.exists(path): z.write(path, f"video/{a['platform']}.mp4")
    return Response(buf.getvalue(), media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="brandforge-{cid}.zip"'})
