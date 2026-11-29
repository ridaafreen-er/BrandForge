"""Server-side X OAuth 2.0 PKCE and X API v2 helpers."""
import base64, json, os, time, urllib.parse, urllib.request, urllib.error

API="https://api.x.com"

def _request(url, method="GET", headers=None, body=None, timeout=45):
    req=urllib.request.Request(url,data=body,headers=headers or {},method=method)
    try:
        with urllib.request.urlopen(req,timeout=timeout) as r:
            raw=r.read(); return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail=e.read().decode("utf-8","replace")[:1000]
        raise RuntimeError(f"X API returned HTTP {e.code}: {detail or e.reason}") from e

def oauth_authorize_url(client_id, redirect_uri, state, challenge):
    params={"response_type":"code","client_id":client_id,"redirect_uri":redirect_uri,
            "scope":"tweet.read tweet.write users.read media.write offline.access",
            "state":state,"code_challenge":challenge,"code_challenge_method":"S256"}
    return "https://x.com/i/oauth2/authorize?"+urllib.parse.urlencode(params)

def _token_request(data):
    client_id=os.getenv("X_CLIENT_ID",""); client_secret=os.getenv("X_CLIENT_SECRET","")
    headers={"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"}
    if client_secret:
        basic=base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
        headers["Authorization"]="Basic "+basic
    else: data["client_id"]=client_id
    return _request(API+"/2/oauth2/token","POST",headers,urllib.parse.urlencode(data).encode())

def exchange_code(code, verifier, redirect_uri):
    return _token_request({"grant_type":"authorization_code","code":code,"code_verifier":verifier,"redirect_uri":redirect_uri})

def refresh_token(refresh):
    return _token_request({"grant_type":"refresh_token","refresh_token":refresh})

def revoke_token(token, client_id, client_secret=""):
    data={"token":token,"token_type_hint":"refresh_token"}
    headers={"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"}
    if client_secret:
        headers["Authorization"]="Basic "+base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    else: data["client_id"]=client_id
    return _request(API+"/2/oauth2/revoke","POST",headers,urllib.parse.urlencode(data).encode())

def user_me(access):
    return _request(API+"/2/users/me?user.fields=name,username","GET",{"Authorization":"Bearer "+access,"Accept":"application/json"}).get("data",{})

def _api_json(access,url,method="GET",body=None):
    data=json.dumps(body).encode() if body is not None else None
    headers={"Authorization":"Bearer "+access,"Accept":"application/json"}
    if data is not None: headers["Content-Type"]="application/json"
    return _request(url,method,headers,data)

def _multipart(access,url,fields,media_name,media_bytes):
    boundary="----BrandForge"+os.urandom(16).hex(); chunks=[]
    for name,value in fields.items():
        chunks += [f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode()]
    chunks += [f"--{boundary}\r\nContent-Disposition: form-data; name=\"media\"; filename=\"{media_name}\"\r\nContent-Type: video/mp4\r\n\r\n".encode(),media_bytes,f"\r\n--{boundary}--\r\n".encode()]
    return _request(url,"POST",{"Authorization":"Bearer "+access,"Content-Type":f"multipart/form-data; boundary={boundary}","Accept":"application/json"},b"".join(chunks),timeout=90)

def upload_video(access,path):
    size=os.path.getsize(path)
    init=_api_json(access,API+"/2/media/upload/initialize","POST",{"media_type":"video/mp4","total_bytes":size,"media_category":"tweet_video"})
    media_id=str((init.get("data") or {}).get("id") or "")
    if not media_id: raise RuntimeError("X did not return a video media ID.")
    with open(path,"rb") as f:
        part=0
        while True:
            chunk=f.read(4*1024*1024)
            if not chunk: break
            _multipart(access,f"{API}/2/media/upload/{media_id}/append",{"segment_index":part},os.path.basename(path),chunk)
            part+=1
    finalized=_api_json(access,f"{API}/2/media/upload/{media_id}/finalize","POST")
    info=(finalized.get("data") or {}).get("processing_info")
    deadline=time.time()+120
    while info:
        state=info.get("state")
        if state=="succeeded": break
        if state=="failed": raise RuntimeError("X could not process the uploaded video.")
        if time.time()>deadline: raise RuntimeError("X video processing timed out; try again later.")
        time.sleep(min(5,max(1,int(info.get("check_after_secs",1)))))
        status=_request(f"{API}/2/media/upload?command=STATUS&media_id={urllib.parse.quote(media_id)}","GET",{"Authorization":"Bearer "+access,"Accept":"application/json"})
        info=(status.get("data") or {}).get("processing_info")
    return media_id

def create_post(access,text,video_path=None):
    body={"text":text}
    if video_path: body["media"]={"media_ids":[upload_video(access,video_path)]}
    return _api_json(access,API+"/2/tweets","POST",body)
