use anyhow::Error;

use crate::types::{Profile, ProfileResponse};

fn plc_directory() -> String {
    std::env::var("PLC_DIRECTORY_URL").unwrap_or_else(|_| "https://plc.directory".to_string())
}

fn did_document_url(did: &str, plc_url: &str) -> String {
    if did.starts_with("did:web:") {
        let domain = did
            .trim_start_matches("did:web:")
            .split(':')
            .next()
            .unwrap_or("");
        return format!("https://{}/.well-known/did.json", domain);
    }
    format!("{}/{}", plc_url.trim_end_matches('/'), did)
}

async fn did_document(client: &reqwest::Client, url: &str) -> Result<serde_json::Value, Error> {
    Ok(client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await?
        .json::<serde_json::Value>()
        .await?)
}

/// The DID's PDS service endpoint, e.g. `https://shiitake.us-east.host.bsky.network`.
pub async fn did_to_pds(did: &str) -> Result<String, Error> {
    let url = did_document_url(did, &plc_directory());
    let doc = did_document(&reqwest::Client::new(), &url).await?;
    let endpoint = doc["service"][0]["serviceEndpoint"]
        .as_str()
        .unwrap_or("")
        .to_string();
    if endpoint.is_empty() {
        return Err(Error::msg("Invalid did"));
    }
    Ok(endpoint)
}

pub async fn did_to_profile(did: &str) -> Result<Profile, Error> {
    let url = did_document_url(did, &plc_directory());
    profile_at(&reqwest::Client::new(), did, &url).await
}

async fn profile_at(client: &reqwest::Client, did: &str, url: &str) -> Result<Profile, Error> {
    let response = did_document(client, url).await?;

    let handle = response["alsoKnownAs"][0]
        .as_str()
        .unwrap_or("")
        .split("at://")
        .last()
        .unwrap_or("");

    let service_endpoint = response["service"][0]["serviceEndpoint"]
        .as_str()
        .unwrap_or("");

    if service_endpoint.is_empty() {
        return Err(Error::msg("Invalid did"));
    }

    let url = format!(
        "{service_endpoint}/xrpc/com.atproto.repo.getRecord?repo={did}&collection=app.bsky.actor.profile&rkey=self"
    );
    let response = client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await?;

    // A Rocksky-only account (typically on a self-hosted PDS) may never have
    // written a Bluesky profile; the PDS answers 400 RecordNotFound. Index it
    // from the DID document alone instead of failing every commit it makes.
    if response.status() == reqwest::StatusCode::BAD_REQUEST {
        let body: serde_json::Value = response.json().await.unwrap_or_default();
        if body["error"] == "RecordNotFound" {
            return Ok(Profile {
                r#type: "app.bsky.actor.profile".to_string(),
                avatar: None,
                banner: None,
                created_at: None,
                pinned_post: None,
                description: None,
                display_name: None,
                handle: Some(handle.to_string()),
            });
        }
        return Err(Error::msg(format!("profile lookup failed: {body}")));
    }

    let mut response = response
        .error_for_status()?
        .json::<ProfileResponse>()
        .await?;

    response.value.handle = Some(handle.to_string());
    Ok(response.value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    use tokio::net::TcpListener;

    const DID: &str = "did:plc:example";

    // Serve both the DID document and its PDS locally. Each test gets its own
    // port so parallel tests never have to change PLC_DIRECTORY_URL.
    async fn lookup(status: &str, body: serde_json::Value) -> Result<Profile, Error> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let base = format!("http://{}", listener.local_addr()?);
        let doc = json!({
            "alsoKnownAs": ["at://example.test"],
            "service": [{"serviceEndpoint": base}],
        });
        let record_path = format!(
            "/xrpc/com.atproto.repo.getRecord?repo={DID}&collection=app.bsky.actor.profile&rkey=self"
        );
        let serve = async {
            for (path, status, body) in [
                (format!("/{DID}"), "200 OK", doc),
                (record_path, status, body),
            ] {
                let (mut socket, _) = listener.accept().await?;
                let mut lines = BufReader::new(&mut socket).lines();
                assert_eq!(
                    lines.next_line().await?.unwrap(),
                    format!("GET {path} HTTP/1.1")
                );
                while let Some(line) = lines.next_line().await? {
                    if line.is_empty() {
                        break;
                    }
                }
                let body = body.to_string();
                let reply = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\n\
                     Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                socket.write_all(reply.as_bytes()).await?;
            }
            Ok::<_, Error>(())
        };
        let url = did_document_url(DID, &base);
        let client = reqwest::Client::builder()
            .no_proxy()
            .timeout(std::time::Duration::from_secs(5))
            .build()?;
        let (_, profile) = tokio::try_join!(serve, profile_at(&client, DID, &url))?;
        Ok(profile)
    }

    #[test]
    fn web_did_uses_well_known_document() {
        assert_eq!(
            did_document_url("did:web:example.test", "https://plc.directory"),
            "https://example.test/.well-known/did.json"
        );
    }

    #[tokio::test]
    async fn test_did_to_profile() -> Result<(), Error> {
        let profile = lookup(
            "200 OK",
            json!({
                "uri": format!("at://{DID}/app.bsky.actor.profile/self"),
                "cid": "example",
                "value": {"$type": "app.bsky.actor.profile", "displayName": "Example"}
            }),
        )
        .await?;
        assert_eq!(profile.r#type, "app.bsky.actor.profile");
        assert_eq!(profile.display_name.as_deref(), Some("Example"));
        assert_eq!(profile.handle.as_deref(), Some("example.test"));
        Ok(())
    }

    #[tokio::test]
    async fn test_did_to_profile_without_bluesky_profile_record() -> Result<(), Error> {
        let profile = lookup("400 Bad Request", json!({"error": "RecordNotFound"})).await?;
        assert_eq!(profile.r#type, "app.bsky.actor.profile");
        assert_eq!(profile.handle.as_deref(), Some("example.test"));
        assert!(profile.display_name.is_none());
        assert!(profile.avatar.is_none());
        Ok(())
    }

    #[tokio::test]
    async fn pds_outage_is_not_a_missing_profile() {
        let error = lookup("530 Server Error", json!({})).await.unwrap_err();
        assert_eq!(
            error
                .downcast_ref::<reqwest::Error>()
                .unwrap()
                .status()
                .unwrap()
                .as_u16(),
            530
        );
    }
}
