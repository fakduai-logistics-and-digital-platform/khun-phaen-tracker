//! Sign-in from inside the Discord Activity. Discord vouches for the person; only an account that proved it owns
//! that Discord ID (see `discord`) can be signed in with it.
use crate::{auth, db, discord_api, http};
use discord_api::Auth;
use serde::Deserialize;
use serde_json::{json, Value};
use worker::*;

/// Generous, because everyone in Discord reaches the API from Discord's proxy addresses.
const ATTEMPTS_PER_WINDOW: i64 = 60;
const WINDOW: i64 = 300;

fn refuse(status: u16, reason: &str, message: &str) -> Result<Response> {
    Ok(Response::from_json(&json!({"error":message,"reason":reason}))?.with_status(status))
}
fn rejected() -> Result<Response> {
    refuse(502, "discord_error", "Discord did not confirm the sign-in; try again")
}

async fn application_id(env: &Env, bot: &str) -> Option<String> {
    let app = discord_api::call(env, Method::Get, "/applications/@me", Auth::Bot(bot), None).await.ok()?;
    app["id"].as_str().filter(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit())).map(str::to_owned)
}

async fn discord_id(env: &Env, app: &str, secret: &str, code: &str) -> Option<String> {
    let mut form = Url::parse("http://form.invalid").ok()?;
    form.query_pairs_mut()
        .append_pair("client_id", app)
        .append_pair("client_secret", secret)
        .append_pair("grant_type", "authorization_code")
        .append_pair("code", code);
    let grant = discord_api::call(env, Method::Post, "/oauth2/token", Auth::Form, form.query().map(str::to_owned)).await.ok()?;
    let me = discord_api::call(env, Method::Get, "/users/@me", Auth::Bearer(grant["access_token"].as_str()?), None).await.ok()?;
    me["id"].as_str().map(str::to_owned)
}

pub async fn rate_limited(req: &Request, db: &D1Database) -> Result<bool> {
    let ip = req.headers().get("CF-Connecting-IP")?.unwrap_or_else(|| "local".into());
    let key = auth::digest(&format!("/discord-activity:{ip}"));
    let now = db::now();
    #[derive(Deserialize)]
    struct Attempts {
        attempts: i64,
    }
    let count: Option<Attempts> = db::first(db, "INSERT INTO auth_attempts(key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END, expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts", &[key.into(), (now + WINDOW).into(), now.into(), now.into()]).await?;
    Ok(count.is_none_or(|c| c.attempts > ATTEMPTS_PER_WINDOW))
}

pub async fn in_activity(env: &Env, instance: &str, code: &str) -> std::result::Result<(), (u16, &'static str)> {
    if instance.is_empty() || instance.len() > 160 || !instance.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        || code.is_empty() || code.len() > 200
    {
        return Err((400, "Discord Activity and authorization code required"));
    }
    let unavailable = (503, "Discord Activity is unavailable");
    let denied = (403, "Discord could not verify you in this Activity");
    let bot = discord_api::token(env).ok_or(unavailable)?;
    let secret = discord_api::secret(env, "DISCORD_CLIENT_SECRET").ok_or(unavailable)?;
    let app = application_id(env, &bot).await.ok_or(unavailable)?;
    let id = discord_id(env, &app, &secret, code).await.ok_or(denied)?;
    let activity = discord_api::call(env, Method::Get, &format!("/applications/{app}/activity-instances/{instance}"), Auth::Bot(&bot), None)
        .await.map_err(|outcome| match outcome {
            discord_api::Outcome::Unreachable => denied,
            _ => unavailable,
        })?;
    if activity["instance_id"].as_str() != Some(instance)
        || !activity["users"].as_array().is_some_and(|users| users.iter().any(|user| user.as_str() == Some(id.as_str())))
    {
        return Err(denied);
    }
    Ok(())
}

pub async fn activity(req: &mut Request, env: &Env) -> Result<Response> {
    let (Some(bot), Some(secret)) = (discord_api::token(env), discord_api::secret(env, "DISCORD_CLIENT_SECRET")) else {
        return refuse(503, "unavailable", "Discord sign-in is not configured");
    };
    let input = http::body(req).await?;
    let code = http::text(&input, "code");
    if code.is_empty() || code.len() > 200 {
        return http::error(400, "Authorization code required");
    }
    let db = env.d1("DB")?;
    if rate_limited(req, &db).await? {
        return http::error(429, "Too many attempts; try again later");
    }
    let Some(app) = application_id(env, &bot).await else {
        return rejected();
    };
    let Some(id) = discord_id(env, &app, &secret, code).await else {
        return rejected();
    };
    let found: Vec<Value> = db::all(&db, "SELECT u.id FROM users u JOIN discord_links l ON l.user_id=u.id AND l.discord_id=trim(u.discord_id) WHERE l.verified=1 AND l.discord_id=? AND u.is_active=1 LIMIT 2", &[id.into()]).await?;
    // Two accounts proving the same Discord ID leave no way to tell which one is meant.
    let [only] = found.as_slice() else {
        return refuse(404, "not_linked", "No single account has verified this Discord ID");
    };
    let user: Option<auth::User> = db::first(&db, "SELECT * FROM users WHERE id=?", &[http::text(only, "id").into()]).await?;
    match user {
        Some(user) => auth::start_session(&db, &user).await,
        None => rejected(),
    }
}
