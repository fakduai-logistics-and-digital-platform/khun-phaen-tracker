//! Direct messages from the Discord bot for assignments and mentions. The whole feature is off until the
//! `DISCORD_BOT_TOKEN` secret exists.
use crate::{auth, db, discord_api, discord_message, http, notifications};
use serde::Deserialize;
use serde_json::{json, Value};
use worker::*;

const CODE_TTL: i64 = 600;
const CODE_COOLDOWN: i64 = 60;
const CODES_PER_DAY: i64 = 10;
const CODE_ATTEMPTS: i64 = 5;
const BATCH: i64 = 8;
const MAX_ATTEMPTS: i64 = 6;
const JOB_TTL: i64 = 86_400;

#[derive(Deserialize)]
struct Link {
    discord_id: String,
    verified: i64,
    enabled: i64,
    code_expires_at: i64,
}

fn valid_id(id: &str) -> bool {
    (17..=20).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit())
}
fn code_hash(user: &str, code: &str) -> String {
    auth::digest(&format!("discord:{user}:{code}"))
}
fn refuse(status: u16, reason: &str, message: &str) -> Result<Response> {
    Ok(Response::from_json(&json!({"error":message,"reason":reason}))?.with_status(status))
}

async fn status(env: &Env, user: &auth::User) -> Result<Response> {
    let id = user.discord_id.as_deref().unwrap_or_default().trim();
    let link: Option<Link> = db::first(
        &env.d1("DB")?,
        "SELECT discord_id,verified,enabled,code_expires_at FROM discord_links WHERE user_id=?",
        &[user.id.clone().into()],
    )
    .await?;
    // A link proves one ID only: changing the ID on the profile makes it unverified again.
    let current = link.as_ref().filter(|l| l.discord_id == id);
    http::ok(json!({
        "success": true,
        "available": discord_api::token(env).is_some(),
        "discord_id": id,
        "valid_id": valid_id(id),
        "verified": current.is_some_and(|l| l.verified == 1),
        "enabled": link.as_ref().is_none_or(|l| l.enabled == 1),
        "code_pending": current.is_some_and(|l| l.code_expires_at > db::now()),
    }))
}

async fn send_code(req: &mut Request, env: &Env, user: &auth::User) -> Result<Response> {
    let Some(token) = discord_api::token(env) else {
        return refuse(503, "unavailable", "Discord notifications are not configured");
    };
    let input = http::body(req).await?;
    let locale = if http::text(&input, "locale") == "en" { "en" } else { "th" };
    let id = user.discord_id.as_deref().unwrap_or_default().trim().to_owned();
    if !valid_id(&id) {
        return refuse(400, "invalid_id", "Save a numeric Discord user ID first");
    }
    let mut random = [0u8; 4];
    getrandom::getrandom(&mut random).map_err(|e| Error::RustError(e.to_string()))?;
    let code = format!("{:06}", u32::from_le_bytes(random) % 1_000_000);
    let db = env.d1("DB")?;
    let now = db::now();
    db::run(
        &db,
        "INSERT OR IGNORE INTO discord_links(user_id,discord_id) VALUES(?,?)",
        &[user.id.clone().into(), id.clone().into()],
    )
    .await?;
    let claimed: Option<Value> = db::first(&db, "UPDATE discord_links SET verified=CASE WHEN discord_id=?1 THEN verified ELSE 0 END,channel_id=CASE WHEN discord_id=?1 THEN channel_id END,discord_id=?1,locale=?2,code_hash=?3,code_expires_at=?4,code_attempts=0,code_sent_at=?5,window_sends=CASE WHEN window_started_at<=?5-86400 THEN 1 ELSE window_sends+1 END,window_started_at=CASE WHEN window_started_at<=?5-86400 THEN ?5 ELSE window_started_at END WHERE user_id=?6 AND code_sent_at<=?5-?7 AND (window_started_at<=?5-86400 OR window_sends<?8) RETURNING user_id", &[id.clone().into(), locale.into(), code_hash(&user.id, &code).into(), (now + CODE_TTL).into(), now.into(), user.id.clone().into(), CODE_COOLDOWN.into(), CODES_PER_DAY.into()]).await?;
    if claimed.is_none() {
        return refuse(429, "too_many", "Wait before requesting another code");
    }
    let text = discord_message::code(locale, &code);
    match discord_api::direct_message(env, &token, &id, None, &text).await {
        discord_api::Outcome::Sent(channel) => {
            db::run(
                &db,
                "UPDATE discord_links SET channel_id=? WHERE user_id=?",
                &[channel.into(), user.id.clone().into()],
            )
            .await?;
            http::ok(json!({"success":true}))
        }
        discord_api::Outcome::Unreachable => refuse(
            409,
            "unreachable",
            "The bot cannot message this user. Check the ID, join the bot's server and allow direct messages",
        ),
        _ => refuse(502, "discord_error", "Discord did not accept the message; try again later"),
    }
}

async fn verify(req: &mut Request, env: &Env, user: &auth::User) -> Result<Response> {
    let input = http::body(req).await?;
    let code = http::text(&input, "code").trim().to_owned();
    let id = user.discord_id.as_deref().unwrap_or_default().trim().to_owned();
    let db = env.d1("DB")?;
    // The attempt is counted in the same statement that reads the hash, so parallel guesses cannot exceed the cap.
    let row: Option<Value> = db::first(&db, "UPDATE discord_links SET code_attempts=code_attempts+1 WHERE user_id=? AND discord_id=? AND code_hash IS NOT NULL AND code_expires_at>? AND code_attempts<? RETURNING code_hash", &[user.id.clone().into(), id.into(), db::now().into(), CODE_ATTEMPTS.into()]).await?;
    let Some(row) = row else {
        return refuse(400, "expired", "The code expired; request a new one");
    };
    if http::text(&row, "code_hash") != code_hash(&user.id, &code) {
        return refuse(400, "wrong_code", "The code does not match");
    }
    db::run(
        &db,
        "UPDATE discord_links SET verified=1,enabled=1,code_hash=NULL,code_expires_at=0 WHERE user_id=?",
        &[user.id.clone().into()],
    )
    .await?;
    status(env, user).await
}

pub async fn handle(req: &mut Request, env: &Env, user: &auth::User, parts: &[&str]) -> Result<Response> {
    if auth::token(req).is_some_and(|t| crate::api_keys::is_key(&t)) {
        return http::error(403, "Account changes require a signed-in session");
    }
    match (req.method(), parts.get(3).copied(), parts.len()) {
        (Method::Get, None, 3) => status(env, user).await,
        (Method::Post, Some("code"), 4) => send_code(req, env, user).await,
        (Method::Post, Some("verify"), 4) => verify(req, env, user).await,
        (Method::Patch, None, 3) => {
            let input = http::body(req).await?;
            let Some(enabled) = input["enabled"].as_bool() else {
                return http::error(400, "enabled must be true or false");
            };
            db::run(
                &env.d1("DB")?,
                "UPDATE discord_links SET enabled=? WHERE user_id=?",
                &[i32::from(enabled).into(), user.id.clone().into()],
            )
            .await?;
            status(env, user).await
        }
        _ => http::error(404, "Not found"),
    }
}

/// Queues a DM for a notification written earlier in the same batch, if its recipient wants one.
pub fn job_statement(db: &D1Database, notification: &str) -> Result<D1PreparedStatement> {
    db::statement(db, "INSERT OR IGNORE INTO discord_jobs(id,notification_id,created_at) SELECT ?,n.id,? FROM notifications n JOIN users u ON u.id=n.recipient_user_id JOIN discord_links l ON l.user_id=u.id AND l.discord_id=trim(u.discord_id) WHERE n.id=? AND l.verified=1 AND l.enabled=1", &[db::id().into(), db::now().into(), notification.into()])
}

pub async fn deliver_due(env: &Env) -> Result<()> {
    let db = env.d1("DB")?;
    let now = db::now();
    db::run(&db, "DELETE FROM discord_jobs WHERE created_at<?", &[(now - JOB_TTL).into()]).await?;
    let Some(token) = discord_api::token(env) else {
        return Ok(());
    };
    // Conditions are checked at send time: read, revoked, unlinked or muted notifications are dropped.
    let eligible = format!("FROM discord_jobs j JOIN notifications n ON n.id=j.notification_id JOIN users u ON u.id=n.recipient_user_id AND u.is_active=1 JOIN discord_links l ON l.user_id=u.id AND l.discord_id=trim(u.discord_id) AND l.verified=1 AND l.enabled=1 WHERE n.read_at IS NULL AND {}", notifications::ACCESS);
    db::run(&db, &format!("DELETE FROM discord_jobs WHERE id NOT IN(SELECT j.id {eligible})"), &[]).await?;
    #[derive(Deserialize)]
    struct Job {
        id: String,
        attempts: i64,
        payload: String,
        user_id: String,
        discord_id: String,
        channel_id: Option<String>,
        locale: String,
    }
    let jobs: Vec<Job> = db::all(&db, &format!("SELECT j.id,j.attempts,n.payload,l.user_id,l.discord_id,l.channel_id,l.locale {eligible} AND j.next_attempt<=? AND j.claimed_until<=? ORDER BY j.created_at LIMIT ?"), &[now.into(), now.into(), BATCH.into()]).await?;
    let app_url = http::setting(env, "APP_URL");
    let share_url = http::setting(env, "PUBLIC_URL");
    for job in jobs {
        let claimed: Option<Value> = db::first(
            &db,
            "UPDATE discord_jobs SET claimed_until=? WHERE id=? AND claimed_until<=? RETURNING id",
            &[(now + 120).into(), job.id.clone().into(), now.into()],
        )
        .await?;
        if claimed.is_none() {
            continue;
        }
        let meta: Value = serde_json::from_str(&job.payload)?;
        let text = discord_message::notification(&job.locale, &meta, &app_url, &share_url);
        let outcome = discord_api::direct_message(env, &token, &job.discord_id, job.channel_id.as_deref(), &text).await;
        let (wait, stop) = match outcome {
            discord_api::Outcome::Sent(channel) => {
                db.batch(vec![
                    db::statement(&db, "UPDATE discord_links SET channel_id=? WHERE user_id=?", &[channel.into(), job.user_id.into()])?,
                    db::statement(&db, "DELETE FROM discord_jobs WHERE id=?", &[job.id.into()])?,
                ])
                .await?;
                continue;
            }
            discord_api::Outcome::Unreachable => {
                db::run(&db, "DELETE FROM discord_jobs WHERE id=?", &[job.id.into()]).await?;
                continue;
            }
            discord_api::Outcome::StaleChannel => {
                db::run(&db, "UPDATE discord_links SET channel_id=NULL WHERE user_id=?", &[job.user_id.into()]).await?;
                (0, false)
            }
            // Further requests would only add to Discord's invalid-request count.
            discord_api::Outcome::BadToken => {
                console_error!("Discord rejected the bot token");
                (3600, true)
            }
            discord_api::Outcome::RateLimited(seconds) => (seconds, true),
            discord_api::Outcome::Failed => ((60i64 << job.attempts.min(6)).min(3600), false),
        };
        db::run(
            &db,
            "UPDATE discord_jobs SET attempts=attempts+1,next_attempt=?,claimed_until=0 WHERE id=?",
            &[(now + wait).into(), job.id.clone().into()],
        )
        .await?;
        db::run(&db, "DELETE FROM discord_jobs WHERE id=? AND attempts>=?", &[job.id.into(), MAX_ATTEMPTS.into()]).await?;
        if stop {
            break;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::valid_id;
    #[test]
    fn only_numeric_snowflakes_are_ids() {
        assert!(valid_id("123456789012345678"));
        assert!(!valid_id("user#1234"));
        assert!(!valid_id("12345678"));
        assert!(!valid_id("12345678901234567890123"));
        assert!(!valid_id("12345678901234567/"));
    }
}
