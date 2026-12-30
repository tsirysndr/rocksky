//! One worker per local spool. The exclusive lock makes interrupted jobs
//! immediately reclaimable on restart, without guessing a lease duration.
use crate::{auth, catalogue::CatalogueTrack, crypto, error::ApiError, ingest, state::AppState};
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Extension, Json,
};
use futures::FutureExt;
use serde_json::{json, Value};
use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqliteSynchronous},
    SqlitePool,
};
use std::{fs::File, path::PathBuf, sync::Arc, time::Duration};
use tokio::sync::Notify;

pub(crate) struct Queue {
    db: SqlitePool,
    dir: PathBuf,
    key: String,
    wake: Arc<Notify>,
    _lock: File,
}

#[derive(sqlx::FromRow)]
pub(crate) struct Job {
    pub id: String,
    owner: String,
    token: String,
    pub filename: String,
    pub provider: Option<String>,
    pub track: Option<String>,
    pub inserting_key: Option<String>,
    attempts: i64,
}

impl Queue {
    pub async fn start(state: AppState) -> anyhow::Result<Arc<Self>> {
        let dir = state.config.queue_dir.clone();
        let key = state.config.storage_encryption_key.clone();
        crypto::encrypt_credential(&key, "check")?;
        std::fs::create_dir_all(&dir)?;
        let lock = File::options()
            .create(true)
            .append(true)
            .open(dir.join("worker.lock"))?;
        lock.try_lock()?;
        let db = SqlitePool::connect_with(
            SqliteConnectOptions::new()
                .filename(dir.join("jobs.sqlite3"))
                .create_if_missing(true)
                .journal_mode(SqliteJournalMode::Wal)
                .synchronous(SqliteSynchronous::Full),
        )
        .await?;
        sqlx::raw_sql(
            "CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, token TEXT,
            filename TEXT NOT NULL, provider TEXT, track TEXT, inserting_key TEXT,
            attempts INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT (unixepoch()),
            status TEXT NOT NULL DEFAULT 'queued', code INTEGER, body TEXT, finished INTEGER
        );
        CREATE INDEX IF NOT EXISTS ready ON jobs(due) WHERE finished IS NULL;
        UPDATE jobs SET status='queued' WHERE status='processing';",
        )
        .execute(&db)
        .await?;
        // Upgrade existing spools without disturbing pending receipts.
        let migrated: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM pragma_table_info('jobs') WHERE name='submission')",
        )
        .fetch_one(&db)
        .await?;
        if !migrated {
            sqlx::query("ALTER TABLE jobs ADD COLUMN submission TEXT")
                .execute(&db)
                .await?;
        }
        sqlx::query("CREATE UNIQUE INDEX IF NOT EXISTS submissions ON jobs(owner,submission)")
            .execute(&db)
            .await?;
        // A crash can leave an uncommitted receipt or an already completed file.
        for entry in std::fs::read_dir(&dir)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with("incoming-")
                && name.len() == 41
                && entry.file_type()?.is_file()
                && sqlx::query("SELECT 1 FROM jobs WHERE id=? AND finished IS NULL")
                    .bind(name)
                    .fetch_optional(&db)
                    .await?
                    .is_none()
            {
                std::fs::remove_file(entry.path())?;
            }
        }
        let wake = Arc::new(Notify::new());
        let queue = Arc::new(Self {
            db,
            dir,
            key,
            wake: wake.clone(),
            _lock: lock,
        });
        let weak = Arc::downgrade(&queue);
        tokio::spawn(async move {
            let mut cleanup = tokio::time::Instant::now();
            while let Some(queue) = weak.upgrade() {
                if tokio::time::Instant::now() >= cleanup {
                    if let Err(e) =
                        sqlx::query("DELETE FROM jobs WHERE finished < unixepoch()-86400")
                            .execute(&queue.db)
                            .await
                    {
                        tracing::warn!(error=%e,"upload job cleanup failed");
                    }
                    cleanup = tokio::time::Instant::now() + Duration::from_secs(3600);
                }
                match queue.step(&state).await {
                    Ok(true) => continue,
                    Ok(false) => (),
                    Err(e) => tracing::error!(error=%e,"upload worker failed"),
                }
                drop(queue);
                let _ = tokio::time::timeout(Duration::from_secs(1), wake.notified()).await;
            }
        });
        Ok(queue)
    }

    pub async fn enqueue(
        &self,
        caller: auth::Caller,
        path: tempfile::TempPath,
        filename: String,
        provider: Option<String>,
        submission: Option<String>,
    ) -> anyhow::Result<String> {
        let token = crypto::encrypt_credential(&self.key, &caller.token)?;
        let id = path.file_name().unwrap().to_string_lossy().into_owned();
        // Transfer ownership before committing. A cancelled request must never
        // unlink the file after SQLite has accepted the insert.
        tokio::fs::File::open(&self.dir).await?.sync_all().await?;
        let file = path.keep()?;
        // Concurrent attempts for the same submission must converge even if
        // the first response was lost. NULL keeps legacy POSTs independent.
        let result = sqlx::query(
            "INSERT INTO jobs(id,owner,token,filename,provider,submission) VALUES(?,?,?,?,?,?)
             ON CONFLICT(owner,submission) DO NOTHING",
        )
        .bind(&id)
        .bind(&caller.user_id)
        .bind(token)
        .bind(filename)
        .bind(provider)
        .bind(&submission)
        .execute(&self.db)
        .await;
        match result {
            Ok(r) if r.rows_affected() == 0 => {
                tokio::fs::remove_file(file).await?;
                let original =
                    sqlx::query_scalar("SELECT id FROM jobs WHERE owner=? AND submission=?")
                        .bind(caller.user_id)
                        .bind(submission)
                        .fetch_one(&self.db)
                        .await?;
                return Ok(original);
            }
            Err(e) => {
                let _ = tokio::fs::remove_file(file).await;
                return Err(e.into());
            }
            Ok(_) => (),
        }
        self.wake.notify_one();
        Ok(id)
    }

    pub async fn catalogued(&self, id: &str, track: &CatalogueTrack) -> anyhow::Result<()> {
        sqlx::query("UPDATE jobs SET track=? WHERE id=?")
            .bind(serde_json::to_string(track)?)
            .bind(id)
            .execute(&self.db)
            .await?;
        Ok(())
    }

    pub async fn inserting(&self, id: &str, key: &str) -> anyhow::Result<()> {
        sqlx::query("UPDATE jobs SET inserting_key=? WHERE id=?")
            .bind(key)
            .bind(id)
            .execute(&self.db)
            .await?;
        Ok(())
    }

    async fn run(
        &self,
        state: &AppState,
        job: &Job,
    ) -> Result<Json<ingest::UploadAccepted>, ApiError> {
        let token =
            crypto::decrypt_credential(&self.key, &job.token).map_err(ApiError::internal)?;
        let caller =
            auth::authenticate_token(state.store.as_ref(), &state.config.jwt_secret, token).await?;
        if caller.user_id != job.owner {
            return Err(ApiError::unauthorized("Upload owner changed"));
        }
        ingest::process(state, self, job, caller).await
    }

    async fn step(&self, state: &AppState) -> anyhow::Result<bool> {
        let Some(job) = sqlx::query_as::<_, Job>(
            "UPDATE jobs SET status='processing', attempts=attempts+1
             WHERE id=(SELECT id FROM jobs WHERE finished IS NULL AND due<=unixepoch()
                       ORDER BY due,rowid LIMIT 1)
             RETURNING *",
        )
        .fetch_optional(&self.db)
        .await?
        else {
            return Ok(false);
        };
        let attempt = tokio::time::timeout(Duration::from_secs(900), self.run(state, &job));
        let result = std::panic::AssertUnwindSafe(attempt)
            .catch_unwind()
            .await
            .unwrap_or_else(|_| Ok(Err(ApiError::internal("upload worker panicked"))))
            .unwrap_or_else(|_| Err(ApiError::upstream("Upload processing timed out")));
        let (status, code, body) = match result {
            Ok(Json(result)) => ("completed", StatusCode::OK, serde_json::to_value(result)?),
            Err(e)
                if job.attempts < state.config.max_attempts
                    && (e.status.is_server_error() || matches!(e.status.as_u16(), 408 | 429)) =>
            {
                let delay = (1_i64 << (job.attempts - 1).min(6)).min(60);
                tracing::warn!(job=%job.id,attempt=job.attempts,error=%e.code,delay,"retrying upload");
                sqlx::query("UPDATE jobs SET status='retrying',due=unixepoch()+? WHERE id=?")
                    .bind(delay)
                    .bind(&job.id)
                    .execute(&self.db)
                    .await?;
                return Ok(true);
            }
            Err(e) => ("failed", e.status, e.body()),
        };
        sqlx::query(
            "UPDATE jobs SET status=?,code=?,body=?,finished=unixepoch(),
             token=NULL,track=NULL,inserting_key=NULL WHERE id=?",
        )
        .bind(status)
        .bind(i64::from(code.as_u16()))
        .bind(body.to_string())
        .bind(&job.id)
        .execute(&self.db)
        .await?;
        tracing::info!(job=%job.id,attempts=job.attempts,status,%code,"upload finished");
        if let Err(e) = tokio::fs::remove_file(self.dir.join(&job.id)).await {
            tracing::warn!(error=%e,"could not remove staged upload");
        }
        Ok(true)
    }
}

pub(crate) async fn status(
    State(state): State<AppState>,
    Extension(queue): Extension<Arc<Queue>>,
    Path(id): Path<String>,
    headers: HeaderMap,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let caller =
        auth::authenticate(state.store.as_ref(), &state.config.jwt_secret, &headers).await?;
    let (status, attempts, code, body): (String, i64, Option<i64>, Option<String>) =
        sqlx::query_as("SELECT status,attempts,code,body FROM jobs WHERE id=? AND owner=?")
            .bind(&id)
            .bind(caller.user_id)
            .fetch_optional(&queue.db)
            .await?
            .ok_or_else(|| ApiError::not_found("Upload job not found"))?;
    if let (Some(code), Some(body)) = (code, body) {
        let mut value: Value = serde_json::from_str(&body).map_err(ApiError::internal)?;
        value["status"] = json!(status);
        value["jobId"] = json!(id);
        value["attempts"] = json!(attempts);
        return Ok((
            StatusCode::from_u16(code as u16).map_err(ApiError::internal)?,
            Json(value),
        ));
    }
    Ok((
        StatusCode::ACCEPTED,
        Json(json!({"status":status,"jobId":id,"attempts":attempts})),
    ))
}
