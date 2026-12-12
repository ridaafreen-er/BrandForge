"""LinkedIn OAuth and organic post helpers."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.linkedin.com"
AUTH = "https://www.linkedin.com/oauth/v2/authorization"
TOKEN = "https://www.linkedin.com/oauth/v2/accessToken"
MEMBER_SCOPES = "openid profile w_member_social"
ORGANIZATION_SCOPES = "w_organization_social r_organization_admin"


def organization_access():
    """Organization scopes need LinkedIn Community Management approval; requesting them without it fails login."""
    return os.getenv("LINKEDIN_ORGANIZATION_ACCESS", "false").lower() == "true"


def scopes():
    return f"{MEMBER_SCOPES} {ORGANIZATION_SCOPES}" if organization_access() else MEMBER_SCOPES


def _request(url, method="GET", headers=None, body=None):
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read()
            return (json.loads(raw) if raw else {}), response.headers
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:1000]
        raise RuntimeError(f"LinkedIn API returned HTTP {error.code}: {detail or error.reason}") from error


def authorization_url(client_id, redirect_uri, state):
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "scope": scopes(),
        "state": state,
    }
    return AUTH + "?" + urllib.parse.urlencode(params)


def exchange_code(code, redirect_uri):
    data = urllib.parse.urlencode({
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
        "client_id": os.environ["LINKEDIN_CLIENT_ID"],
        "client_secret": os.environ["LINKEDIN_CLIENT_SECRET"],
    }).encode()
    result, _ = _request(TOKEN, "POST", {"Content-Type": "application/x-www-form-urlencoded"}, data)
    return result


def refresh_token(refresh):
    data = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "refresh_token": refresh,
        "client_id": os.environ["LINKEDIN_CLIENT_ID"],
        "client_secret": os.environ["LINKEDIN_CLIENT_SECRET"],
    }).encode()
    result, _ = _request(TOKEN, "POST", {"Content-Type": "application/x-www-form-urlencoded"}, data)
    return result


def _headers(access):
    return {
        "Authorization": "Bearer " + access,
        "Accept": "application/json",
        "LinkedIn-Version": os.getenv("LINKEDIN_API_VERSION", "202611"),
        "X-Restli-Protocol-Version": "2.0.0",
    }


def member_info(access):
    result, _ = _request(API + "/v2/userinfo", headers=_headers(access))
    return result


def organizations(access):
    if not organization_access():
        return []
    query = urllib.parse.urlencode({
        "q": "roleAssignee",
        "role": "ADMINISTRATOR",
        "state": "APPROVED",
        "start": "0",
        "count": "100",
    })
    result, _ = _request(API + "/rest/organizationAcls?" + query, headers=_headers(access))
    entries = []
    for acl in result.get("elements", []):
        urn = acl.get("organizationalTarget", "")
        org_id = urn.rsplit(":", 1)[-1] if urn else ""
        if not org_id:
            continue
        projection = urllib.parse.urlencode({"projection": "(id,localizedName)"})
        detail, _ = _request(
            API + "/rest/organizations/" + urllib.parse.quote(org_id, safe="") + "?" + projection,
            headers=_headers(access),
        )
        entries.append({
            "id": urn,
            "name": detail.get("localizedName") or org_id,
        })
    return entries


def create_post(access, author, text):
    payload = {
        "author": author,
        "commentary": text,
        "visibility": "PUBLIC",
        "distribution": {
            "feedDistribution": "MAIN_FEED",
            "targetEntities": [],
            "thirdPartyDistributionChannels": [],
        },
        "lifecycleState": "PUBLISHED",
        "isReshareDisabledByAuthor": False,
    }
    result, headers = _request(
        API + "/rest/posts",
        "POST",
        {**_headers(access), "Content-Type": "application/json"},
        json.dumps(payload).encode(),
    )
    post_id = headers.get("x-restli-id") or result.get("id")
    if not post_id:
        raise RuntimeError("LinkedIn did not return a post ID.")
    return str(post_id)
