use reqwest::{
    dns::{Addrs, Name, Resolve, Resolving},
    header::CONTENT_TYPE,
    redirect, Client, Url,
};
use serde::Serialize;
use std::{io, net::IpAddr, sync::Arc, time::Duration};

const MAX_SOURCE_BYTES: usize = 4 * 1024 * 1024;
const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;
const CANNOT_FETCH: &str = "fetchFailed";
const YOUTUBE_TRANSCRIPT_PANEL: &str =
    "https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ExtractionSource {
    url: String,
    content_type: String,
    text: String,
}

#[tauri::command]
pub(crate) async fn notex_fetch_extraction_source(
    url: String,
    panel_request: Option<serde_json::Value>,
) -> Result<ExtractionSource, String> {
    let (url, content_type, bytes) =
        fetch_public_source(url, panel_request, MAX_SOURCE_BYTES, |mime| {
            matches!(
                mime,
                "text/html"
                    | "application/xhtml+xml"
                    | "text/plain"
                    | "application/json"
                    | "text/vtt"
            )
        })
        .await?;
    Ok(ExtractionSource {
        url,
        content_type,
        text: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

#[tauri::command]
pub(crate) async fn notex_fetch_image(url: String) -> Result<tauri::ipc::Response, String> {
    let (_, _, bytes) = fetch_public_source(url, None, MAX_IMAGE_BYTES, |mime| {
        mime.starts_with("image/") || mime == "application/octet-stream" || mime.is_empty()
    })
    .await?;
    // The shared importer checks the file signature and decodes the image before storage.
    Ok(tauri::ipc::Response::new(bytes))
}

async fn fetch_public_source(
    url: String,
    panel_request: Option<serde_json::Value>,
    limit: usize,
    accepts: fn(&str) -> bool,
) -> Result<(String, String, Vec<u8>), String> {
    let url = Url::parse(&url).map_err(|_| "invalidUrl")?;
    if !is_public_http_url(&url) {
        return Err("invalidUrl".into());
    }
    if panel_request.as_ref().is_some_and(|body| {
        url.as_str() != YOUTUBE_TRANSCRIPT_PANEL || body.to_string().len() > 4096
    }) {
        return Err("invalidUrl".into());
    }

    let allow_redirect = panel_request.is_none();
    let client = Client::builder()
        .no_proxy()
        .dns_resolver(Arc::new(PublicDns))
        .timeout(Duration::from_secs(15))
        .redirect(redirect::Policy::custom(move |attempt| {
            if !allow_redirect
                || attempt.previous().len() >= 5
                || !is_public_http_url(attempt.url())
            {
                attempt.error("Unsupported redirect")
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|_| CANNOT_FETCH)?;
    let request = match panel_request {
        Some(body) => client.post(url).json(&body),
        None => client.get(url),
    };
    let mut response = request
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| CANNOT_FETCH)?;
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_owned();
    let mime = content_type.split(';').next().unwrap_or_default().trim();
    if !accepts(&mime.to_ascii_lowercase()) {
        return Err("unsupportedContent".into());
    }
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err("sourceTooLarge".into());
    }
    let url = response.url().to_string();
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| CANNOT_FETCH)? {
        if bytes.len() + chunk.len() > limit {
            return Err("sourceTooLarge".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok((url, content_type, bytes))
}

struct PublicDns;

impl Resolve for PublicDns {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let addresses: Vec<_> = tokio::net::lookup_host((name.as_str(), 0))
                .await?
                .filter(|address| is_public_address(address.ip()))
                .collect();
            if addresses.is_empty() {
                return Err(io::Error::other("No public address for the source").into());
            }
            Ok(Box::new(addresses.into_iter()) as Addrs)
        })
    }
}

fn is_public_http_url(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url.host_str().is_some_and(|host| {
            let host = host.trim_matches(['[', ']']).trim_end_matches('.');
            if let Ok(ip) = host.parse() {
                is_public_address(ip)
            } else {
                host.contains('.') && !host.ends_with(".localhost") && !host.ends_with(".local")
            }
        })
}

fn is_public_address(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(ip) => {
            let [a, b, _, _] = ip.octets();
            a != 0
                && a < 224
                && (a, b) != (169, 254)
                && !(a == 100 && (64..=127).contains(&b))
                && !ip.is_private()
                && !ip.is_loopback()
                && !ip.is_documentation()
                && !(a == 198 && (b == 18 || b == 19))
        }
        IpAddr::V6(ip) => {
            let [first, second, ..] = ip.segments();
            (0x2000..=0x3fff).contains(&first)
                && first != 0x2002
                && first != 0x3fff
                && !(first == 0x2001 && (second <= 0x01ff || second == 0x0db8))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn image_import_rejects_non_public_sources_before_fetching() {
        for value in [
            "file:///tmp/test.png",
            "http://localhost/test.png",
            "http://[::1]/",
        ] {
            assert!(
                matches!(notex_fetch_image(value.into()).await, Err(code) if code == "invalidUrl")
            );
        }
    }

    #[test]
    fn limits_extraction_to_public_http_sources() {
        assert!(is_public_http_url(
            &Url::parse("https://example.org/article").unwrap()
        ));
        for value in [
            "file:///etc/hosts",
            "https://user@example.org/",
            "https://example.org:8080/",
            "http://localhost/",
            "http://0x7f000001/",
            "http://169.254.169.254/",
            "http://[::ffff:192.168.1.1]/",
        ] {
            assert!(!is_public_http_url(&Url::parse(value).unwrap()), "{value}");
        }
    }
}
