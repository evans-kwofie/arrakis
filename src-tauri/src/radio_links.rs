// Remote embeds may request browser windows, but never receive native IPC access.
pub fn external_radio_url(url: &tauri::Url) -> Option<String> {
    if url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port_or_known_default() == Some(443)
        && matches!(url.host_str(), Some(
            "open.spotify.com" | "accounts.spotify.com" | "www.spotify.com" |
            "spotify.com" | "spotify.link" | "www.youtube.com" | "music.youtube.com" | "youtu.be"
        ))
    {
        return Some(url.to_string());
    }
    // Resolve Spotify app links through HTTPS, including on machines without Spotify installed.
    if url.scheme() == "spotify" {
        let (kind, id) = url.path().split_once(':')?;
        if matches!(kind, "track" | "album" | "playlist" | "artist" | "episode" | "show")
            && id.len() == 22 && id.bytes().all(|byte| byte.is_ascii_alphanumeric())
        {
            return Some(format!("https://open.spotify.com/{kind}/{id}"));
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::external_radio_url;

    #[test]
    fn permits_spotify_browser_and_app_links() {
        for link in ["https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl?go=1", "https://accounts.spotify.com/login"] {
            assert_eq!(external_radio_url(&link.parse().unwrap()).as_deref(), Some(link));
        }
        assert_eq!(external_radio_url(&"spotify:track:11dFghVXANMlKmJXsNCbNl".parse().unwrap()).as_deref(),
            Some("https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl"));
    }

    #[test]
    fn rejects_unrelated_hosts_and_unsafe_schemes() {
        for link in ["https://open.spotify.com.evil.example/", "https://open.spotify.com@evil.example/", "https://evil.example@open.spotify.com/", "https://open.spotify.com:8443/", "http://open.spotify.com/", "file:///etc/passwd", "javascript:alert(1)", "spotify:track:invalid", "https://example.com/"] {
            assert!(external_radio_url(&link.parse().unwrap()).is_none(), "accepted {link}");
        }
    }
}
