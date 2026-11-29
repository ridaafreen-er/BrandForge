"""WordPress.com OAuth and publishing helpers."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

API = "https://public-api.wordpress.com"
AUTH = API + "/oauth2/authorize"
TOKEN = API + "/oauth2/token"


def _request(url, method="GET", access=None, body=None):
    headers = {"Accept": "application/json"}
    if access:
        headers["Authorization"] = "Bearer " + access
    if body is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:1000]
        raise RuntimeError(f"WordPress.com API returned HTTP {error.code}: {detail or error.reason}") from error


def authorization_url(client_id, redirect_uri, state):
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "scope": "posts",
        "state": state,
    }
    return AUTH + "?" + urllib.parse.urlencode(params)


def exchange_code(code, redirect_uri):
    body = urllib.parse.urlencode({
        "client_id": os.environ["WORDPRESS_CLIENT_ID"],
        "client_secret": os.environ["WORDPRESS_CLIENT_SECRET"],
        "code": code,
        "grant_type": "authorization_code",
        "redirect_uri": redirect_uri,
    }).encode()
    return _request(TOKEN, "POST", body=body)


def sites(access):
    result = _request(API + "/rest/v1.1/me/sites?number=100", access=access)
    return [
        {
            "id": str(site["ID"]),
            "name": site.get("name") or site.get("URL") or str(site["ID"]),
            "url": site.get("URL"),
        }
        for site in result.get("sites", [])
        if site.get("ID") is not None
    ]


def user_info(access):
    return _request(API + "/rest/v1.1/me", access=access)


def publish_post(access, site_id, title, content):
    url = f"{API}/rest/v1.1/sites/{urllib.parse.quote(str(site_id), safe='')}/posts/new"
    body = urllib.parse.urlencode({
        "title": title,
        "content": content,
        "status": "publish",
    }).encode()
    result = _request(url, "POST", access=access, body=body)
    post_id = result.get("ID") or result.get("id")
    post_url = result.get("URL") or result.get("url")
    if not post_id or not post_url:
        raise RuntimeError("WordPress.com did not confirm the published post.")
    return str(post_id), post_url
