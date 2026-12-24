//! Key, tempo and fingerprint, off the response path. Decoding a whole file
//! is CPU work, so it runs on a blocking thread, and nothing about it can fail
//! the upload that triggered it.

use crate::store::Store;
use std::sync::Arc;

pub fn spawn(store: Arc<dyn Store>, bytes: Vec<u8>, extension: String, track_id: String) {
    tokio::spawn(async move {
        let analysis =
            tokio::task::spawn_blocking(move || rocksky_audio::analyze(&bytes, &extension)).await;
        let Ok(Some(analysis)) = analysis else {
            tracing::info!(track_id, "audio analysis produced nothing");
            return;
        };
        if analysis.key.is_none() && analysis.bpm.is_none() && analysis.fingerprint.is_none() {
            return;
        }
        match store
            .store_analysis(
                &track_id,
                analysis.key.as_deref(),
                analysis.bpm,
                analysis.fingerprint.as_deref(),
            )
            .await
        {
            Ok(()) => tracing::info!(
                track_id,
                key = analysis.key.as_deref().unwrap_or("?"),
                bpm = analysis
                    .bpm
                    .map(|b| format!("{b:.1}"))
                    .unwrap_or_else(|| "?".into()),
                fingerprint = analysis.fingerprint.is_some(),
                "stored audio analysis"
            ),
            Err(err) => tracing::warn!(track_id, error = %err, "could not store the analysis"),
        }
    });
}
