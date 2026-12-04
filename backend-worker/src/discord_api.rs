//! Discord REST calls for direct messages and Activity sign-in. No Gateway connection is involved.
use crate::http;
use serde_json::{json, Value};
use worker::*;

const API: &str = "https://discord.com/api/v10";
const SUPPRESS_EMBEDS: u8 = 1 << 2;

pub enum Outcome {
    /// Carries the DM channel id so later messages skip opening it.
    Sent(String),
    /// Unknown user, no shared server, or direct messages closed. Retrying cannot help.
    Unreachable,
    StaleChannel,
    BadToken,
    RateLimited(i64),
    Failed,
}

pub fn token(env: &Env) -> Option<String> {
    secret(env, "DISCORD_BOT_TOKEN")
}

pub fn secret(env: &Env, name: &str) -> Option<String> {
    env.secret(name)
        .ok()
        .map(|s| s.to_string().trim().to_owned())
        .filter(|s| !s.is_empty())
}

fn classify(status: u16, code: i64, retry_after: Option<f64>) -> Outcome {
    match (status, code) {
        (401, _) => Outcome::BadToken,
        (429, _) | (_, 40003) => Outcome::RateLimited(retry_after.map_or(600, |s| s.ceil() as i64).clamp(1, 3600)),
        (_, 10003) => Outcome::StaleChannel,
        (_, 10013 | 50007 | 50033 | 50278) | (403, _) => Outcome::Unreachable,
        _ => Outcome::Failed,
    }
}

pub enum Auth<'a> {
    Bot(&'a str),
    Bearer(&'a str),
    /// The OAuth token exchange authenticates in its form body.
    Form,
}

pub async fn call(env: &Env, method: Method, path: &str, auth: Auth<'_>, body: Option<String>) -> std::result::Result<Value, Outcome> {
    // The override exists for local tests only; production leaves it unset.
    let base = Some(http::setting(env, "DISCORD_API_URL"))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| API.into());
    let app_url = http::setting(env, "APP_URL");
    let request = || -> Result<Request> {
        let headers = Headers::new();
        let form = matches!(auth, Auth::Form);
        headers.set("Content-Type", if form { "application/x-www-form-urlencoded" } else { "application/json" })?;
        match auth {
            Auth::Bot(token) => headers.set("Authorization", &format!("Bot {token}"))?,
            Auth::Bearer(token) => headers.set("Authorization", &format!("Bearer {token}"))?,
            Auth::Form => {}
        }
        headers.set("User-Agent", &format!("DiscordBot ({app_url}, 1.0)"))?;
        let mut init = RequestInit::new();
        init.with_method(method).with_headers(headers).with_redirect(RequestRedirect::Manual);
        if let Some(body) = body {
            init.with_body(Some(body.into()));
        }
        Request::new_with_init(&format!("{base}{path}"), &init)
    };
    let request = request().map_err(|_| Outcome::Failed)?;
    let mut response = Fetch::Request(request).send().await.map_err(|_| Outcome::Failed)?;
    let status = response.status_code();
    let retry_after = response
        .headers()
        .get("Retry-After")
        .ok()
        .flatten()
        .and_then(|v| v.parse::<f64>().ok());
    let value: Value = response.json().await.unwrap_or(Value::Null);
    if (200..300).contains(&status) {
        Ok(value)
    } else {
        Err(classify(status, value["code"].as_i64().unwrap_or(0), value["retry_after"].as_f64().or(retry_after)))
    }
}

async fn post(env: &Env, token: &str, path: &str, body: Value) -> std::result::Result<Value, Outcome> {
    call(env, Method::Post, path, Auth::Bot(token), Some(body.to_string())).await
}

pub async fn direct_message(env: &Env, token: &str, user: &str, channel: Option<&str>, content: &str) -> Outcome {
    let channel = match channel {
        Some(id) => id.to_owned(),
        None => match post(env, token, "/users/@me/channels", json!({"recipient_id":user})).await {
            Ok(value) => match value["id"].as_str().filter(|s| s.bytes().all(|b| b.is_ascii_digit())) {
                Some(id) => id.to_owned(),
                None => return Outcome::Failed,
            },
            Err(outcome) => return outcome,
        },
    };
    let message = json!({"content":content,"allowed_mentions":{"parse":[]},"flags":SUPPRESS_EMBEDS});
    match post(env, token, &format!("/channels/{channel}/messages"), message).await {
        Ok(_) => Outcome::Sent(channel),
        Err(outcome) => outcome,
    }
}

#[cfg(test)]
mod tests {
    use super::{classify, Outcome};
    #[test]
    fn errors_decide_between_retrying_and_giving_up() {
        assert!(matches!(classify(403, 50007, None), Outcome::Unreachable));
        assert!(matches!(classify(400, 50278, None), Outcome::Unreachable));
        assert!(matches!(classify(401, 0, None), Outcome::BadToken));
        assert!(matches!(classify(429, 0, Some(2.4)), Outcome::RateLimited(3)));
        assert!(matches!(classify(404, 10003, None), Outcome::StaleChannel));
        assert!(matches!(classify(500, 0, None), Outcome::Failed));
    }
}
