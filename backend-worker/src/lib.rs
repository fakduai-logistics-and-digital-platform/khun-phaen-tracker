mod ai;
mod api_keys;
mod auth;
mod background;
mod bulk;
mod cache;
mod schedules;
pub use ai::AiGateway;
pub use background::Scheduler;
mod cascades;
mod comments;
mod db;
mod discord;
mod discord_api;
mod events;
mod discord_login;
mod discord_message;
mod share;
mod documents;
mod file_urls;
mod http;
mod mcp;
mod notifications;
mod pagination;
mod qa;
mod qa_history;
mod qa_numbers;
mod qa_query;
mod realtime;
mod records;
mod retros;
mod s3_client;
mod settings;
mod task_history;
mod statistics;
mod storage;
mod storage_admin;
mod task_query;
mod test_runs;
mod uploads;
mod users;
mod workspaces;
mod workzy;
pub use auth::AuthService;
pub use realtime::WorkspaceRoom;
use serde_json::{json, Value};
pub use storage::RustFsService;
use worker::*;

#[event(fetch)]
pub async fn main(mut req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let origin = req.headers().get("Origin")?;
    if origin
        .as_deref()
        .is_some_and(|o| !http::origin_allowed(&http::setting(&env, "ALLOWED_ORIGIN"), o))
    {
        return http::error(403, "Origin not allowed");
    }
    if req.method() == Method::Options {
        return http::cors(Response::empty()?, origin.as_deref(), &env);
    }
    let response = match route(&mut req, &env).await {
        Ok(response) => response,
        Err(err) => http::failure(err)?,
    };
    if response.status_code() == 101 {
        return Ok(response);
    }
    http::cors(response, origin.as_deref(), &env)
}
pub(crate) async fn route(req: &mut Request, env: &Env) -> Result<Response> {
    let path = req.path();
    let parts: Vec<_> = path.trim_matches('/').split('/').collect();
    if req.method() == Method::Get && matches!(path.as_str(), "/" | "/health") {
        return http::ok(
            json!({"status":"ok","service":"khun-phaen-worker","storage":"rustfs","database":"d1"}),
        );
    }
    if path == "/ws" {
        return realtime::upgrade(req, env).await;
    }
    if path == "/api/rooms" || path.starts_with("/api/rooms/") {
        return http::error(
            410,
            "Peer sync has been retired; use backend APIs and realtime tickets",
        );
    }
    if path == "/mcp" {
        return mcp::handle(req, env).await;
    }
    if req.method() == Method::Get && path == "/share/task" {
        return share::task(req, env).await;
    }
    if parts.first() != Some(&"api") {
        return http::error(404, "Not found");
    }
    if matches!(req.method(), Method::Post | Method::Put | Method::Patch)
        && !path.ends_with("/attachments")
        && !(path.ends_with("/comments") && req.method() == Method::Post)
        && !req
            .headers()
            .get("Content-Type")?
            .unwrap_or_default()
            .starts_with("application/json")
    {
        return http::error(415, "application/json required");
    }
    if parts.get(1) == Some(&"auth") {
        let action = parts.get(2).copied().unwrap_or_default();
        if (matches!(action, "login" | "invite" | "setup-password") && req.method() == Method::Post)
            || (action == "me" && req.method() == Method::Put)
            || (action == "users"
                && parts.len() == 4
                && matches!(req.method(), Method::Put | Method::Delete))
        {
            if auth::token(req).is_some_and(|t| api_keys::is_key(&t)) {
                return http::error(403, "Account changes require a signed-in session");
            }
            // Request headers are copied explicitly. Browser-controlled internal identity headers are ignored.
            let headers = Headers::new();
            headers.set("Content-Type", "application/json")?;
            for key in ["Authorization", "X-Setup-Token"] {
                if let Some(v) = req.headers().get(key)? {
                    headers.set(key, &v)?
                }
            }
            headers.set(
                "X-Client-IP",
                &req.headers()
                    .get("CF-Connecting-IP")?
                    .unwrap_or_else(|| "local".into()),
            )?;
            let body = if req.method() == Method::Delete {
                "{}".to_owned()
            } else {
                http::body(req).await?.to_string()
            };
            if body.len() > 16384 {
                return http::error(413, "Auth body too large");
            }
            let internal = Request::new_with_init(
                &format!(
                    "https://internal/{}",
                    if action == "users" {
                        format!("users/{}", parts[3])
                    } else {
                        action.to_owned()
                    }
                ),
                RequestInit::new()
                    .with_method(req.method())
                    .with_headers(headers)
                    .with_body(Some(body.into())),
            )?;
            let fallback = internal.clone()?;
            let via_do = async {
                env.durable_object("AUTH")?
                    .id_from_name("authentication")?
                    .get_stub()?
                    .fetch_with_request(internal)
                    .await
            };
            return match via_do.await {
                Ok(response) => Ok(response),
                Err(_) => {
                    console_warn!("AuthService unreachable; handling the account request in the Worker");
                    auth::handle_account(env, fallback).await
                }
            };
        }
        if action == "setup-info" && req.method() == Method::Get {
            let token = req
                .url()?
                .query_pairs()
                .find(|(k, _)| k == "token")
                .map(|(_, v)| v.into_owned())
                .unwrap_or_default();
            let user: Option<Value> = db::first(
                &env.d1("DB")?,
                "SELECT email FROM users WHERE setup_token_hash=?",
                &[auth::digest(&token).into()],
            )
            .await?;
            return match user {
                Some(u) => http::ok(json!({"success":true,"email":u["email"]})),
                None => http::error(400, "Invalid setup token"),
            };
        }
        if action == "logout" && req.method() == Method::Post {
            if let Some(token) = auth::token(req) {
                db::run(
                    &env.d1("DB")?,
                    "DELETE FROM sessions WHERE token_hash=?",
                    &[auth::digest(&token).into()],
                )
                .await?;
            }
            return http::ok(json!({"success":true}));
        }
    }
    if path == "/api/public/retros/discord-join" && req.method() == Method::Post {
        return retros::join_activity(req, env).await;
    }
    if parts.len() >= 4 && parts[1] == "public" && parts[2] == "retros" {
        return retros::public(req, env, &parts).await;
    }
    if parts.len() >= 5
        && parts[1] == "public"
        && parts[2] == "workspaces"
        && req.method() == Method::Get
    {
        let key = cache::public_key(req)?;
        let stamp = cache::fingerprint(env, parts[3]).await;
        if let (Some(k), Some(stamp)) = (&key, &stamp) {
            // Cached entries are "<fingerprint>\n<body>"; a stale fingerprint means the data changed.
            if let Some(body) = cache::get(env, k)
                .await
                .and_then(|entry| {
                    entry
                        .split_once('\n')
                        .map(|(s, b)| (s.to_owned(), b.to_owned()))
                })
                .filter(|(cached, _)| cached == stamp)
                .map(|(_, body)| body)
            {
                return cache::json(body);
            }
        }
        if let Some(mut response) = public(req, env, &parts).await? {
            if response.status_code() != 200 {
                return Ok(response);
            }
            let body = response.text().await?;
            if let (Some(k), Some(stamp)) = (&key, &stamp) {
                cache::put(env, k, &format!("{stamp}\n{body}")).await;
            }
            return cache::json(body);
        }
    }
    // Signed file links carry their own authorization (see file_urls); the storage object verifies it.
    if req.method() == Method::Get
        && path.starts_with("/api/files/")
        && req.url()?.query_pairs().any(|(k, _)| k == "sig")
    {
        return storage::forward(req, env, parts.get(2).copied().unwrap_or_default()).await;
    }
    if path == "/api/auth/discord/activity" && req.method() == Method::Post {
        return discord_login::activity(req, env).await;
    }
    let Some(user) = auth::authenticate(req, env).await? else {
        return http::error(401, "Not logged in");
    };
    if api_keys::is_runner(&user) && !api_keys::runner_allows(&req.method(), &parts) {
        return http::error(
            403,
            "A runner key can only read test runs and cases and report results",
        );
    }
    // MCP tool calls replay through this router with host "internal"; only the outer request is counted.
    if req.url()?.host_str() != Some("internal") {
        if let Some(token) = auth::token(req).filter(|t| api_keys::is_key(t)) {
            if let Some(wait) = api_keys::throttle(env, &token).await? {
                let response = http::error(429, "API key rate limit exceeded; slow down")?;
                response.headers().set("Retry-After", &wait.to_string())?;
                return Ok(response);
            }
        }
    }
    if parts.get(1) == Some(&"integrations") && parts.get(2) == Some(&"workzy") {
        return workzy::handle(req, env, &user, &parts).await;
    }
    if parts.get(1) == Some(&"auth") && parts.get(2) == Some(&"api-keys") {
        return api_keys::handle(req, env, &user, &parts).await;
    }
    if parts.get(1) == Some(&"auth") && parts.get(2) == Some(&"discord") {
        return discord::handle(req, env, &user, &parts).await;
    }
    if path == "/api/auth/me" && req.method() == Method::Get {
        return http::ok(user.public());
    }
    if path == "/api/auth/users/profiles" && req.method() == Method::Get {
        return users::profiles(req, env, &user).await;
    }
    if path == "/api/auth/users" && req.method() == Method::Get {
        return users::list(req, env, &user).await;
    }
    if matches!(path.as_str(), "/api/my/tasks" | "/api/my/tasks/stats")
        && req.method() == Method::Get
    {
        return task_query::list(req, env, None, &user).await;
    }
    if parts.get(1) == Some(&"retros") {
        return retros::handle(req, env, &user, &parts).await;
    }
    if parts.get(1) == Some(&"notifications") {
        if parts.get(2) == Some(&"realtime-ticket") && req.method() == Method::Post {
            return realtime::personal_ticket(env, &user, &auth::token(req).unwrap_or_default(), None)
                .await;
        }
        return notifications::handle(req, env, &user, &parts).await;
    }
    if matches!(parts.get(1), Some(&"test-cases" | &"test-suites")) && parts.len() >= 3 {
        return qa::resource(req, env, &user, parts[1], parts[2], parts.get(3).copied()).await;
    }
    if parts.len() >= 4
        && parts[1] == "admin"
        && matches!(parts[2], "storage" | "ai")
        && parts[3] == "config"
    {
        return settings::handle(req, env, &user, parts[2], parts.get(4) == Some(&"reset")).await;
    }
    if parts.len() >= 4 && parts[1] == "admin" && parts[2] == "storage" {
        return storage::forward(req, env, "admin").await;
    }
    if parts.len() == 4
        && parts[1] == "admin"
        && parts[2] == "ai"
        && matches!(parts[3], "models" | "embeddings-models")
    {
        return ai::forward(req, env, "admin").await;
    }
    if parts.get(1) == Some(&"files")
        && (req.method() == Method::Get
            || (path == "/api/files/sign" && req.method() == Method::Post))
    {
        return storage::forward(req, env, parts.get(2).copied().unwrap_or_default()).await;
    }
    if parts.get(1) == Some(&"workspaces") {
        if parts.len() >= 5 && parts[3] == "ai" {
            return ai::forward(req, env, parts[2]).await;
        }
        if parts.len() >= 6
            && matches!(parts[3], "tasks" | "test-cases")
            && parts[5] == "attachments"
        {
            return storage::forward(req, env, parts[2]).await;
        }

        if parts.len() >= 6 && parts[3] == "tasks" && parts[5] == "comments" {
            return storage::forward(req, env, parts[2]).await;
        }
        if parts.len() == 6
            && parts[3] == "sprints"
            && parts[5] == "archive"
            && req.method() == Method::Post
        {
            return statistics::archive(req, env, &user, &parts).await;
        }
        if parts.len() >= 4 && parts[3] == "test-runs" {
            return test_runs::handle(req, env, &user, &parts).await;
        }
        if parts.len() >= 4 && matches!(parts[3], "test-cases" | "test-suites") {
            return qa::workspace(
                req,
                env,
                Some(&user),
                parts[2],
                parts[3],
                parts.get(4).copied(),
            )
            .await;
        }
        if parts.len() == 4 && parts[3] == "events" && req.method() == Method::Get {
            return events::feed(req, env, &user, parts[2]).await;
        }
        if parts.len() == 5 && parts[3] == "tasks" && parts[4] == "next" && req.method() == Method::Get {
            return events::next_task(req, env, &user, parts[2]).await;
        }
        if parts.len() == 4 && parts[3] == "realtime-ticket" && req.method() == Method::Post {
            return realtime::ticket(env, &user, parts[2], &auth::token(req).unwrap_or_default())
                .await;
        }
        if parts.len() >= 4 && documents::fields(parts[3]).is_some() {
            return documents::handle(req, env, &user, &parts).await;
        }
        return workspaces::handle(req, env, &user, &parts).await;
    }
    http::error(404, "Not found")
}

#[event(scheduled)]
pub async fn scheduled(_event: ScheduledEvent, env: Env, ctx: ScheduleContext) {
    ctx.wait_until(async move {
        let result = async {
            env.durable_object("SCHEDULER")?
                .id_from_name("background")?
                .get_stub()?
                .fetch_with_str("https://internal/tick")
                .await
        }
        .await;
        if result.is_err() {
            console_error!("Scheduled delivery failed; persisted jobs remain available for retry");
        }
    });
}
async fn public(req: &mut Request, env: &Env, parts: &[&str]) -> Result<Option<Response>> {
    if matches!(parts[4], "test-cases" | "test-suites" | "all-test-cases") {
        let all = parts[4] == "all-test-cases";
        return qa::workspace(
            req,
            env,
            None,
            parts[3],
            if all { "test-cases" } else { parts[4] },
            if all {
                Some("all")
            } else {
                parts.get(5).copied()
            },
        )
        .await
        .map(Some);
    }
    if parts[4] == "projects" {
        // Only id and name are public; they let a shared QA page offer a project switch.
        let projects = records::values(env, parts[3], "projects").await?;
        let list: Vec<Value> = projects
            .iter()
            .map(|p| json!({"id":http::text(p,"id"),"name":http::text(p,"name")}))
            .collect();
        return http::ok(json!(list)).map(Some);
    }
    if parts[4] == "summary" {
        return test_runs::summary(env, parts[3]).await.map(Some);
    }
    if parts[4] == "test-runs" && parts.get(5) == Some(&"latest") {
        return http::ok(test_runs::latest(env, parts[3]).await?).map(Some);
    }
    Ok(None)
}
