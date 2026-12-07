use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::time::{Duration, Instant};
use tauri_plugin_opener::OpenerExt;
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, net::TcpListener, sync::{Mutex, watch}};

const REDIRECT: &str = "http://127.0.0.1:43821/spotify/callback";
const SCOPES: &str = "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative";
const TOKEN_URL: &str = "https://accounts.spotify.com/api/token";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile { pub id: String, pub name: String, pub premium: Option<bool> }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status { pub profile: Option<Profile>, pub remembered: bool }
struct Session { client_id: String, access: String, refresh: String, expires: Instant, profile: Profile, remembered: bool }
#[derive(Default)]
struct Inner { session: Option<Session>, pending: Option<watch::Sender<bool>>, generation: u64 }
#[derive(Default)]
pub struct SpotifyState(Mutex<Inner>);

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().timeout(Duration::from_secs(20)).redirect(reqwest::redirect::Policy::none())
        .build().map_err(|_| "Couldn’t start the Spotify connection.".into())
}
fn validate_client(id: &str) -> Result<(), String> {
    if id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit()) { Ok(()) }
    else { Err("Spotify connection isn’t configured in this build yet.".into()) }
}
fn credential(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("com.arrakis.reader.spotify", id).map_err(|_| "The secure credential store is unavailable.".into())
}
fn remember(id: &str, refresh: &str) -> bool {
    credential(id).and_then(|entry| entry.set_password(refresh).map_err(|_| "Couldn’t save Spotify sign-in.".into())).is_ok()
}
fn forget(id: &str) -> Result<(), String> {
    match credential(id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Couldn’t remove Spotify sign-in from the secure credential store. Try disconnecting again.".into()),
    }
}
fn random_secret() -> String { URL_SAFE_NO_PAD.encode(rand::random::<[u8; 32]>()) }
fn challenge(verifier: &str) -> String { URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())) }
fn authorization_url(id: &str, state: &str, verifier: &str) -> tauri::Url {
    let mut url = tauri::Url::parse("https://accounts.spotify.com/authorize").unwrap();
    url.query_pairs_mut().extend_pairs([("client_id", id), ("response_type", "code"), ("redirect_uri", REDIRECT),
        ("state", state), ("scope", SCOPES), ("code_challenge_method", "S256"), ("code_challenge", &challenge(verifier))]);
    url
}

#[derive(Deserialize)]
struct Token { access_token: String, refresh_token: Option<String>, expires_in: u64 }
async fn token_request(form: &[(&str, &str)]) -> Result<Token, String> {
    token_request_at(TOKEN_URL, form).await
}
async fn token_request_at(endpoint: &str, form: &[(&str, &str)]) -> Result<Token, String> {
    let response = client()?.post(endpoint).form(form).send().await.map_err(|_| "Couldn’t reach Spotify. Check your connection and try again.")?;
    if response.status() == 400 || response.status() == 401 { return Err("Spotify sign-in expired or was rejected. Connect Spotify again.".into()); }
    if !response.status().is_success() { return Err("Spotify couldn’t complete sign-in. Try again shortly.".into()); }
    response.json().await.map_err(|_| "Spotify returned an invalid sign-in response.".into())
}
async fn profile(access: &str) -> Result<Profile, String> {
    let response = client()?.get("https://api.spotify.com/v1/me").bearer_auth(access).send().await.map_err(|_| "Couldn’t load your Spotify account.")?;
    if response.status() == 403 { return Err("Spotify denied access to your account (403). Check that the Spotify account signed in through your browser matches an email in this app’s Users Management list, and that the developer app owner has active Premium. This response does not identify which requirement failed.".into()); }
    if !response.status().is_success() { return Err("Couldn’t verify your Spotify account. Connect again.".into()); }
    let data: Value = response.json().await.map_err(|_| "Spotify returned an invalid account response.")?;
    let id = data["account_id"].as_str().or_else(|| data["id"].as_str()).filter(|s| !s.is_empty()).ok_or("Spotify didn’t return an account identifier.")?.to_owned();
    Ok(Profile { name: data["display_name"].as_str().unwrap_or(&id).to_owned(), id, premium: data["product"].as_str().map(|product| product == "premium") })
}

// Only a matching, unambiguous callback can finish authorization. Bad requests
// (including favicon requests and callbacks for another attempt) are ignored.
fn callback(request: &str, expected_state: &str) -> Option<Result<String, String>> {
    let mut lines = request.split("\r\n");
    let line = lines.next()?;
    let mut parts = line.split_whitespace();
    if parts.next()? != "GET" { return None; }
    let path = parts.next()?;
    if !path.starts_with("/spotify/callback?") || parts.next()? != "HTTP/1.1" { return None; }
    let host = lines.find_map(|line| line.split_once(':').filter(|(key, _)| key.eq_ignore_ascii_case("host")).map(|(_, value)| value.trim()));
    if host != Some("127.0.0.1:43821") { return None; }
    let url = tauri::Url::parse(&format!("http://127.0.0.1:43821{path}")).ok()?;
    let pairs: Vec<_> = url.query_pairs().collect();
    let values = |key: &str| pairs.iter().filter(|(name, _)| name == key).map(|(_, value)| value.to_string()).collect::<Vec<_>>();
    let states = values("state");
    if states.len() != 1 || states[0] != expected_state { return None; }
    let errors = values("error"); let codes = values("code");
    if errors.len() == 1 && codes.is_empty() { return Some(Err("Spotify connection was cancelled or denied.".into())); }
    if errors.is_empty() && codes.len() == 1 && !codes[0].is_empty() { return Some(Ok(codes[0].clone())); }
    None
}
async fn receive_code(listener: TcpListener, state: &str) -> Result<String, String> {
    loop {
        let (mut stream, peer) = listener.accept().await.map_err(|_| "Couldn’t receive Spotify’s sign-in response.")?;
        if !peer.ip().is_loopback() { continue; }
        let mut bytes = Vec::new();
        let read = tokio::time::timeout(Duration::from_secs(2), async {
            let mut buf = [0; 1024];
            while bytes.len() < 8192 {
                let n = stream.read(&mut buf).await?;
                if n == 0 { break; }
                bytes.extend_from_slice(&buf[..n]);
                if bytes.windows(4).any(|w| w == b"\r\n\r\n") { break; }
            }
            Ok::<_, std::io::Error>(())
        }).await;
        if !matches!(read, Ok(Ok(()))) { continue; }
        let result = bytes.windows(4).any(|w| w == b"\r\n\r\n").then(|| std::str::from_utf8(&bytes).ok().and_then(|r| callback(r, state))).flatten();
        let (status, body) = if result.is_some() { ("200 OK", "<!doctype html><title>Arrakis Spotify</title><h1>Return to Arrakis</h1><p>Your Spotify response was received. Arrakis will confirm whether the connection succeeded.</p>") }
            else { ("400 Bad Request", "Invalid Spotify callback. Return to Arrakis and try connecting again.") };
        let response = format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}", body.len());
        let _ = tokio::time::timeout(Duration::from_secs(2), stream.write_all(response.as_bytes())).await;
        if let Some(result) = result { return result; }
    }
}
async fn ensure_session(inner: &mut Inner, id: &str) -> Result<(), String> {
    validate_client(id)?;
    if inner.session.as_ref().is_some_and(|s| s.client_id != id) { inner.session = None; }
    if inner.session.is_none() {
        let refresh = match credential(id)?.get_password() {
            Ok(refresh) => refresh,
            Err(keyring::Error::NoEntry) => return Ok(()),
            Err(_) => return Err("Couldn’t read Spotify sign-in from the secure credential store.".into()),
        };
        let token = token_request(&[("grant_type", "refresh_token"), ("refresh_token", &refresh), ("client_id", id)]).await?;
        let user = profile(&token.access_token).await?;
        let refresh = token.refresh_token.unwrap_or(refresh);
        let remembered = remember(id, &refresh);
        inner.session = Some(Session { client_id: id.into(), access: token.access_token, refresh, expires: Instant::now() + Duration::from_secs(token.expires_in.saturating_sub(60)), profile: user, remembered });
    }
    if let Some(session) = &mut inner.session {
        if Instant::now() >= session.expires {
            let token = token_request(&[("grant_type", "refresh_token"), ("refresh_token", &session.refresh), ("client_id", id)]).await?;
            session.access = token.access_token;
            session.expires = Instant::now() + Duration::from_secs(token.expires_in.saturating_sub(60));
            if let Some(refresh) = token.refresh_token { session.remembered = remember(id, &refresh); session.refresh = refresh; }
        }
    }
    Ok(())
}
fn status(inner: &Inner) -> Status { Status { profile: inner.session.as_ref().map(|s| s.profile.clone()), remembered: inner.session.as_ref().is_some_and(|s| s.remembered) } }

#[tauri::command]
pub async fn spotify_status(state: tauri::State<'_, SpotifyState>, client_id: String) -> Result<Status, String> {
    let mut inner = state.0.lock().await; ensure_session(&mut inner, &client_id).await?; Ok(status(&inner))
}
#[tauri::command]
pub async fn spotify_connect(app: tauri::AppHandle, state: tauri::State<'_, SpotifyState>, client_id: String) -> Result<Status, String> {
    validate_client(&client_id)?;
    let mut inner = state.0.lock().await;
    if inner.pending.is_some() { return Err("A Spotify connection is already in progress.".into()); }
    let listener = TcpListener::bind("127.0.0.1:43821").await.map_err(|_| "The Spotify sign-in port is busy. Close the other sign-in attempt and try again.")?;
    let (cancel, mut cancelled) = watch::channel(false);
    inner.generation += 1; let generation = inner.generation; inner.pending = Some(cancel); drop(inner);
    let verifier = random_secret(); let csrf = random_secret();
    let result = async {
        app.opener().open_url(authorization_url(&client_id, &csrf, &verifier).to_string(), None::<&str>).map_err(|_| "Couldn’t open your browser for Spotify sign-in.")?;
        let code = tokio::select! {
            result = tokio::time::timeout(Duration::from_secs(180), receive_code(listener, &csrf)) => result.map_err(|_| "Spotify sign-in timed out. Try connecting again.")??,
            _ = cancelled.changed() => return Err("Spotify connection cancelled.".to_owned()),
        };
        let token = token_request(&[("grant_type", "authorization_code"), ("code", &code), ("redirect_uri", REDIRECT), ("client_id", &client_id), ("code_verifier", &verifier)]).await?;
        let user = profile(&token.access_token).await?;
        let refresh = token.refresh_token.ok_or("Spotify didn’t return a refresh token. Connect again.")?;
        Ok(Session { client_id: client_id.clone(), access: token.access_token, refresh, expires: Instant::now() + Duration::from_secs(token.expires_in.saturating_sub(60)), profile: user, remembered: false })
    }.await;
    let mut inner = state.0.lock().await;
    if inner.generation != generation { return Err("Spotify connection cancelled.".into()); }
    inner.pending = None;
    let mut session = result?; session.remembered = remember(&client_id, &session.refresh); inner.session = Some(session);
    Ok(status(&inner))
}
#[tauri::command]
pub async fn spotify_cancel(state: tauri::State<'_, SpotifyState>) -> Result<(), String> {
    let mut inner = state.0.lock().await; inner.generation += 1;
    if let Some(cancel) = inner.pending.take() { let _ = cancel.send(true); }
    Ok(())
}
#[tauri::command]
pub async fn spotify_disconnect(state: tauri::State<'_, SpotifyState>, client_id: String) -> Result<(), String> {
    validate_client(&client_id)?;
    let mut inner = state.0.lock().await; inner.generation += 1;
    if let Some(cancel) = inner.pending.take() { let _ = cancel.send(true); }
    inner.session = None; forget(&client_id)
}
#[tauri::command]
pub async fn spotify_access_token(state: tauri::State<'_, SpotifyState>, client_id: String) -> Result<String, String> {
    let mut inner = state.0.lock().await; ensure_session(&mut inner, &client_id).await?;
    inner.session.as_ref().map(|s| s.access.clone()).ok_or("Connect Spotify to continue.".into())
}

async fn api(state: &SpotifyState, id: &str, method: reqwest::Method, path: &str, body: Option<Value>) -> Result<Value, String> {
    let mut inner = state.0.lock().await; ensure_session(&mut inner, id).await?;
    for attempt in 0..2 {
        let session = inner.session.as_ref().ok_or("Connect Spotify to continue.")?;
        let mut request = client()?.request(method.clone(), format!("https://api.spotify.com/v1/{path}")).bearer_auth(&session.access);
        if let Some(body) = &body { request = request.json(body); }
        let response = request.send().await.map_err(|_| "Couldn’t reach Spotify. Check your connection.")?;
        let code = response.status();
        if code == 401 && attempt == 0 {
            inner.session.as_mut().unwrap().expires = Instant::now(); ensure_session(&mut inner, id).await?; continue;
        }
        if code == 204 { return Ok(Value::Null); }
        if code == 403 { return Err("Spotify denied playback. Check that this account has Premium and access to the Arrakis Spotify app.".into()); }
        if code == 404 { return Err("Spotify’s player is not ready. Reconnect the player and try again.".into()); }
        if code == 429 { return Err("Spotify is receiving too many requests. Wait a moment before trying again.".into()); }
        if !code.is_success() { return Err("Spotify couldn’t complete that action. Try again.".into()); }
        return response.json().await.map_err(|_| "Spotify returned an invalid response.".into());
    }
    Err("Connect Spotify again to continue.".into())
}
#[tauri::command]
pub async fn spotify_playlists(state: tauri::State<'_, SpotifyState>, client_id: String, offset: u32) -> Result<Value, String> {
    if offset > 10000 { return Err("Invalid playlist offset.".into()); }
    let data = api(&state, &client_id, reqwest::Method::GET, &format!("me/playlists?limit=50&offset={offset}"), None).await?;
    let items: Vec<Value> = data["items"].as_array().into_iter().flatten().filter(|item| item["id"].is_string()).map(|item| json!({ "id": item["id"], "name": item["name"], "uri": item["uri"] })).collect();
    Ok(json!({"items": items, "more": data["next"].is_string(), "offset": offset + 50}))
}
fn playback_body(uri: &str) -> Result<Value, String> {
    let parts: Vec<_> = uri.split(':').collect();
    if parts.len() != 3 || parts[0] != "spotify" || !matches!(parts[1], "track" | "album" | "playlist") || parts[2].len() != 22 || !parts[2].bytes().all(|b| b.is_ascii_alphanumeric()) { return Err("Choose a Spotify track, album or playlist.".into()); }
    Ok(if parts[1] == "track" { json!({"uris": [uri]}) } else { json!({"context_uri": uri}) })
}
#[tauri::command]
pub async fn spotify_play(state: tauri::State<'_, SpotifyState>, client_id: String, device_id: String, uri: String) -> Result<(), String> {
    if device_id.is_empty() || device_id.len() > 256 || !device_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return Err("Spotify’s player is not ready.".into()); }
    api(&state, &client_id, reqwest::Method::PUT, &format!("me/player/play?device_id={device_id}"), Some(playback_body(&uri)?)).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn pkce_matches_rfc7636_vector() { assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"); }
    #[test] fn authorization_contains_challenge_not_verifier() {
        let verifier = random_secret(); let url = authorization_url(&"a".repeat(32), "csrf", &verifier);
        assert!(!url.as_str().contains(&verifier));
        let pairs: std::collections::HashMap<_,_> = url.query_pairs().into_owned().collect();
        assert_eq!(pairs["code_challenge"], challenge(&verifier)); assert_eq!(pairs["redirect_uri"], REDIRECT); assert_eq!(pairs["state"], "csrf");
    }
    fn request(query: &str) -> String { format!("GET /spotify/callback?{query} HTTP/1.1\r\nHost: 127.0.0.1:43821\r\n\r\n") }
    #[test] fn callback_requires_matching_unambiguous_state() {
        assert_eq!(callback(&request("state=ours&code=abc"), "ours").unwrap().unwrap(), "abc");
        for query in ["code=abc", "state=other&code=abc", "state=ours&state=ours&code=abc", "state=ours&code=abc&code=def", "state=ours&code=abc&error=denied"] { assert!(callback(&request(query), "ours").is_none()); }
        assert!(callback(&request("state=ours&error=access_denied"), "ours").unwrap().is_err());
        assert!(callback(&request("state=ours&code=abc").replace("Host: 127.0.0.1:43821", "Host: evil.example"), "ours").is_none());
    }
    #[test] fn playback_rejects_arbitrary_urls_and_builds_correct_context() {
        let id = "11dFghVXANMlKmJXsNCbNl";
        assert_eq!(playback_body(&format!("spotify:track:{id}")).unwrap(), json!({"uris":[format!("spotify:track:{id}")]}));
        assert_eq!(playback_body(&format!("spotify:album:{id}")).unwrap(), json!({"context_uri":format!("spotify:album:{id}")}));
        for uri in ["https://example.com", "spotify:track:bad", "spotify:episode:11dFghVXANMlKmJXsNCbNl"] { assert!(playback_body(uri).is_err()); }
    }
    async fn token_server(status: &str, body: &str) -> (String, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let endpoint = format!("http://{}/token", listener.local_addr().unwrap());
        let response = format!("HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        let task = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut bytes = Vec::new(); let mut buffer = [0; 4096];
            loop {
                let n = socket.read(&mut buffer).await.unwrap(); if n == 0 { break; }
                bytes.extend_from_slice(&buffer[..n]);
                let text = String::from_utf8_lossy(&bytes);
                if let Some((headers, body)) = text.split_once("\r\n\r\n") {
                    let length = headers.lines().find_map(|line| line.to_lowercase().strip_prefix("content-length: ").and_then(|n| n.parse::<usize>().ok())).unwrap_or(0);
                    if body.len() >= length { break; }
                }
            }
            socket.write_all(response.as_bytes()).await.unwrap();
            String::from_utf8(bytes).unwrap()
        });
        (endpoint, task)
    }
    #[tokio::test] async fn token_exchange_uses_form_pkce_without_client_secret() {
        let (url, request) = token_server("200 OK", r#"{"access_token":"test-access","refresh_token":"test-refresh","expires_in":3600}"#).await;
        let token = token_request_at(&url, &[("grant_type", "authorization_code"), ("code_verifier", "test-verifier"), ("code", "a+b"), ("client_id", "test-client")]).await.unwrap();
        assert_eq!(token.access_token, "test-access"); assert_eq!(token.refresh_token.as_deref(), Some("test-refresh"));
        let request = request.await.unwrap();
        assert!(request.contains("application/x-www-form-urlencoded")); assert!(request.contains("code=a%2Bb"));
        assert!(request.contains("code_verifier=test-verifier")); assert!(!request.contains("client_secret"));
    }
    #[tokio::test] async fn refresh_rotation_is_optional_and_errors_do_not_expose_payloads() {
        let (url, request) = token_server("200 OK", r#"{"access_token":"fresh","expires_in":3600}"#).await;
        let token = token_request_at(&url, &[("grant_type", "refresh_token"), ("refresh_token", "private-refresh")]).await.unwrap();
        assert_eq!(token.refresh_token, None); assert_eq!(token.access_token, "fresh"); request.await.unwrap();
        let (url, request) = token_server("400 Bad Request", r#"{"error":"invalid_grant","secret":"private-refresh"}"#).await;
        let error = token_request_at(&url, &[]).await.err().unwrap();
        assert!(error.contains("Connect Spotify again")); assert!(!error.contains("private-refresh")); request.await.unwrap();
    }

}
