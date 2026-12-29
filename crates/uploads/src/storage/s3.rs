use super::{Destination, ObjectError, Objects};
use crate::config::S3Config;
use crate::crypto;
use anyhow::Result;
use async_trait::async_trait;
use s3::creds::Credentials;
use s3::region::Region;
use s3::Bucket;

fn bucket_for(
    endpoint: &str,
    region: &str,
    bucket: &str,
    access_key: &str,
    secret_key: &str,
) -> Result<Box<Bucket>, s3::error::S3Error> {
    let region = Region::Custom {
        region: region.to_string(),
        endpoint: endpoint.to_string(),
    };
    let credentials = Credentials::new(Some(access_key), Some(secret_key), None, None, None)?;
    // R2 and MinIO both want path style, and `crates/navidrome` addresses the
    // same objects that way.
    Ok(Bucket::new(bucket, region, credentials)?.with_path_style())
}

/// What a bucket error means to the person uploading.
pub fn describe_failure(err: &s3::error::S3Error) -> String {
    use s3::error::S3Error;
    match err {
        S3Error::HttpFailWithBody(403, _) => {
            "The bucket refused these credentials (403). Check the access key, secret key, \
             and that they have permission on this bucket."
                .to_string()
        }
        S3Error::HttpFailWithBody(404, _) => {
            "The bucket was not found at that endpoint (404). Check the bucket name and endpoint URL."
                .to_string()
        }
        S3Error::HttpFailWithBody(301, _) => {
            "The bucket exists but in a different region (301). Set the region this bucket actually lives in."
                .to_string()
        }
        S3Error::HttpFailWithBody(status, _) => {
            format!("The bucket rejected the upload ({status}).")
        }
        other => format!("Could not reach the storage endpoint: {other}"),
    }
}

/// `x-amz-meta-*` headers for the user-defined metadata the API also writes.
pub fn metadata_headers(metadata: &[(&str, String)]) -> http02::HeaderMap {
    let mut headers = http02::HeaderMap::new();
    for (name, value) in metadata {
        let name = format!("x-amz-meta-{}", name.to_ascii_lowercase());
        if let (Ok(name), Ok(value)) = (
            http02::header::HeaderName::from_bytes(name.as_bytes()),
            http02::header::HeaderValue::from_str(value),
        ) {
            headers.insert(name, value);
        }
    }
    headers
}

pub struct S3Objects {
    config: S3Config,
    encryption_key: String,
}

impl S3Objects {
    pub fn new(config: S3Config, encryption_key: String) -> Self {
        Self {
            config,
            encryption_key,
        }
    }

    fn managed(&self) -> Result<Box<Bucket>, s3::error::S3Error> {
        bucket_for(
            &self.config.endpoint,
            &self.config.region,
            &self.config.bucket,
            &self.config.access_key_id,
            &self.config.secret_access_key,
        )
    }

    fn resolve(&self, destination: Destination<'_>) -> Result<Box<Bucket>, ObjectError> {
        match destination {
            Destination::Managed => self
                .managed()
                .map_err(|e| ObjectError::S3(describe_failure(&e))),
            Destination::Provider(provider) => {
                let decrypt = |value: &str| {
                    crypto::decrypt_credential(&self.encryption_key, value).map_err(|source| {
                        ObjectError::Credentials {
                            provider: provider.id.clone(),
                            source,
                        }
                    })
                };
                let access_key = decrypt(&provider.access_key)?;
                let secret_key = decrypt(&provider.secret_key)?;
                bucket_for(
                    &provider.endpoint,
                    &provider.region,
                    &provider.bucket,
                    &access_key,
                    &secret_key,
                )
                .map_err(|e| ObjectError::S3(describe_failure(&e)))
            }
        }
    }
}

#[async_trait]
impl Objects for S3Objects {
    async fn put_cover(&self, key: &str, bytes: &[u8], mime: &str) -> Result<()> {
        let bucket = bucket_for(
            &self.config.endpoint,
            &self.config.region,
            &self.config.covers_bucket,
            &self.config.access_key_id,
            &self.config.secret_access_key,
        )?;
        bucket
            .put_object_with_content_type(key, bytes, mime)
            .await?;
        Ok(())
    }

    async fn put_audio(
        &self,
        destination: Destination<'_>,
        key: &str,
        bytes: &[u8],
        mime: &str,
        metadata: &[(&str, String)],
    ) -> Result<(), ObjectError> {
        let bucket = self.resolve(destination)?;
        let bucket = bucket
            .with_extra_headers(metadata_headers(metadata))
            .map_err(|e| ObjectError::S3(describe_failure(&e)))?;
        bucket
            .put_object_with_content_type(key, bytes, mime)
            .await
            .map_err(|e| match &e {
                s3::error::S3Error::HttpFailWithBody(status, _)
                    if *status < 500 && !matches!(*status, 408 | 429) =>
                {
                    ObjectError::Rejected(describe_failure(&e))
                }
                _ => ObjectError::S3(describe_failure(&e)),
            })?;
        Ok(())
    }

    async fn presign_managed_get(&self, key: &str, expires_secs: u32) -> Result<String> {
        Ok(self.managed()?.presign_get(key, expires_secs, None).await?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn metadata_becomes_lowercase_amz_headers() {
        let headers = metadata_headers(&[
            ("userId", "u1".to_string()),
            ("originalFilename", "a%20b.mp3".to_string()),
        ]);
        assert_eq!(headers.get("x-amz-meta-userid").unwrap(), "u1");
        assert_eq!(
            headers.get("x-amz-meta-originalfilename").unwrap(),
            "a%20b.mp3"
        );
    }

    #[test]
    fn a_forbidden_bucket_names_the_credentials() {
        let err = s3::error::S3Error::HttpFailWithBody(403, "denied".into());
        assert!(describe_failure(&err).contains("403"));
    }
}
