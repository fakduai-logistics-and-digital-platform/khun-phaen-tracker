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

async fn discord_id(env: &Env, bot: &str, secret: &str, code: &str) -> Option<String> {
    let application = discord_api::call(env, Method::Get, "/applications/@me", Auth::Bot(bot), None).await.ok()?;
    let mut form = Url::parse("http://form.invalid").ok()?;
    form.query_pairs_mut()
        .append_pair("client_id", application["id"].as_str()?)
        .append_pair("client_secret", secret)
        .append_pair("grant_type", "authorization_code")
        .append_pair("code", code);
    let grant = discord_api::call(env, Method::Post, "/oauth2/token", Auth::Form, form.query().map(str::to_owned)).await.ok()?;
    let me = discord_api::call(env, Method::Get, "/users/@me", Auth::Bearer(grant["access_token"].as_str()?), None).await.ok()?;
    me["id"].as_str().map(str::to_owned)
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
    let ip = req.headers().get("CF-Connecting-IP")?.unwrap_or_else(|| "local".into());
    let key = auth::digest(&format!("/discord-activity:{ip}"));
    let now = db::now();
    #[derive(Deserialize)]
    struct Attempts {
        attempts: i64,
    }
    let count: Option<Attempts> = db::first(&db, "INSERT INTO auth_attempts(key,attempts,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END, expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts", &[key.into(), (now + WINDOW).into(), now.into(), now.into()]).await?;
    if count.is_none_or(|c| c.attempts > ATTEMPTS_PER_WINDOW) {
        return http::error(429, "Too many attempts; try again later");
    }
    let Some(id) = discord_id(env, &bot, &secret, code).await else {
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
