"""Instagram API with Instagram Login: OAuth, long-lived tokens, and content publishing.

Instagram fetches media from a public URL, so every image/video passed here must be
reachable over HTTPS from the internet (see PUBLIC_BASE_URL in main.py).
"""
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

AUTH = "https://www.instagram.com/oauth/authorize"
TOKEN = "https://api.instagram.com/oauth/access_token"
GRAPH = "https://graph.instagram.com"
SCOPES = "instagram_business_basic,instagram_business_content_publish"


def _version():
    return os.getenv("INSTAGRAM_API_VERSION", "v27.0")


def _request(url, method="GET", data=None, timeout=60):
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:1000]
        raise RuntimeError(f"Instagram API returned HTTP {error.code}: {detail or error.reason}") from error


def authorization_url(client_id, redirect_uri, state):
    params = {"client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code", "scope": SCOPES, "state": state}
    return AUTH + "?" + urllib.parse.urlencode(params)


def exchange_code(code, redirect_uri):
    """Code -> short-lived token -> long-lived (~60 day) token."""
    code = code.split("#")[0]  # Instagram appends "#_" to the code
    short = _request(TOKEN, "POST", {
        "client_id": os.environ["INSTAGRAM_CLIENT_ID"],
        "client_secret": os.environ["INSTAGRAM_CLIENT_SECRET"],
        "grant_type": "authorization_code",
        "redirect_uri": redirect_uri,
        "code": code,
    })
    entry = (short.get("data") or [short])[0]
    short_token = entry.get("access_token")
    if not short_token:
        raise RuntimeError("Instagram did not return an access token.")
    query = urllib.parse.urlencode({"grant_type": "ig_exchange_token",
                                    "client_secret": os.environ["INSTAGRAM_CLIENT_SECRET"],
                                    "access_token": short_token})
    return _request(f"{GRAPH}/access_token?{query}")


def refresh_token(access):
    """Extend a long-lived token by another ~60 days (token must be at least 24h old)."""
    query = urllib.parse.urlencode({"grant_type": "ig_refresh_token", "access_token": access})
    return _request(f"{GRAPH}/refresh_access_token?{query}")


def me(access):
    query = urllib.parse.urlencode({"fields": "user_id,username", "access_token": access})
    result = _request(f"{GRAPH}/{_version()}/me?{query}")
    return (result.get("data") or [result])[0]


def _container(access, ig_id, params):
    result = _request(f"{GRAPH}/{_version()}/{ig_id}/media", "POST", {**params, "access_token": access})
    if not result.get("id"):
        raise RuntimeError("Instagram did not return a media container ID.")
    return result["id"]


def _wait_ready(access, container_id, timeout=300):
    """Videos (and carousels containing them) process asynchronously; wait for FINISHED."""
    deadline = time.time() + timeout
    while True:
        query = urllib.parse.urlencode({"fields": "status_code", "access_token": access})
        status = _request(f"{GRAPH}/{_version()}/{container_id}?{query}").get("status_code")
        if status in ("FINISHED", "PUBLISHED") or status is None:
            return
        if status in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"Instagram could not process the media (status {status}). Check the file format and size.")
        if time.time() > deadline:
            raise RuntimeError("Instagram is still processing the media. Try again in a few minutes.")
        time.sleep(10)


def publish(access, ig_id, caption, image_urls=None, video_url=None, ai_generated=False):
    """Publish a Reel (video_url), a single image, or a carousel (2-20 images). Returns (media_id, permalink)."""
    caption = (caption or "")[:2200]
    if video_url:
        params = {"media_type": "REELS", "video_url": video_url, "caption": caption, "share_to_feed": "true"}
        if ai_generated:
            params["is_ai_generated"] = "true"
        creation_id = _container(access, ig_id, params)
    elif image_urls and len(image_urls) == 1:
        creation_id = _container(access, ig_id, {"image_url": image_urls[0], "caption": caption})
    elif image_urls:
        children = [_container(access, ig_id, {"image_url": url, "is_carousel_item": "true"}) for url in image_urls[:20]]
        for child in children:
            _wait_ready(access, child)
        creation_id = _container(access, ig_id, {"media_type": "CAROUSEL", "children": ",".join(children), "caption": caption})
    else:
        raise ValueError("Instagram posts need an image or a video.")
    _wait_ready(access, creation_id)
    media_id = _request(f"{GRAPH}/{_version()}/{ig_id}/media_publish", "POST",
                        {"creation_id": creation_id, "access_token": access}).get("id")
    if not media_id:
        raise RuntimeError("Instagram did not confirm the published post.")
    query = urllib.parse.urlencode({"fields": "permalink", "access_token": access})
    try:
        permalink = _request(f"{GRAPH}/{_version()}/{media_id}?{query}").get("permalink")
    except Exception:
        permalink = None
    return str(media_id), permalink or "https://www.instagram.com/"
