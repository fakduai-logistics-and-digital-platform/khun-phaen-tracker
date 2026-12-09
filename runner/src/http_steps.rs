use crate::{
    actions::{Action, JsonOp},
    config::Config,
};
use anyhow::{anyhow, bail, Context, Result};
use reqwest::{header::HeaderMap, Method};
use serde_json::Value;
use std::{collections::HashMap, time::Duration};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const BODY_PREVIEW: usize = 300;

struct Reply {
    status: u16,
    text: String,
    json: Option<Value>,
}

/// API steps of one case: a cookie jar, saved values and the last response, all fresh per case.
pub struct HttpSteps {
    client: reqwest::Client,
    vars: HashMap<String, String>,
    last: Option<Reply>,
}

impl HttpSteps {
    pub fn new() -> Result<HttpSteps> {
        let client = reqwest::Client::builder()
            .cookie_store(true)
            .timeout(REQUEST_TIMEOUT)
            .user_agent(concat!("kp-runner/", env!("CARGO_PKG_VERSION")))
            .build()?;
        Ok(HttpSteps {
            client,
            vars: HashMap::new(),
            last: None,
        })
    }

    fn last(&self) -> Result<&Reply> {
        self.last
            .as_ref()
            .ok_or_else(|| anyhow!("no request was sent before this check"))
    }

    pub async fn perform(&mut self, action: &Action, config: &Config) -> Result<()> {
        match action {
            Action::Request {
                method,
                url,
                headers,
                body,
            } => {
                let method = Method::from_bytes(method.to_uppercase().as_bytes())
                    .map_err(|_| anyhow!("unknown method {method}"))?;
                let url = render(url, config, &self.vars)?;
                let mut map = HeaderMap::new();
                for (name, value) in headers {
                    let value = render(value, config, &self.vars)?;
                    map.insert(
                        reqwest::header::HeaderName::from_bytes(name.as_bytes())
                            .with_context(|| format!("bad header name {name}"))?,
                        value
                            .parse()
                            .with_context(|| format!("bad value for header {name}"))?,
                    );
                }
                let mut request = self.client.request(method, &url).headers(map);
                if let Some(body) = body.as_deref().filter(|b| !b.is_empty()) {
                    request = request.body(render(body, config, &self.vars)?);
                }
                let response = request
                    .send()
                    .await
                    .with_context(|| format!("could not reach {url}"))?;
                let status = response.status().as_u16();
                let text = response.text().await.unwrap_or_default();
                let json = serde_json::from_str(&text).ok();
                self.last = Some(Reply { status, text, json });
            }
            Action::ExpectStatus { status } => {
                let last = self.last()?;
                if last.status != *status {
                    bail!(
                        "expected status {status} but got {}: {}",
                        last.status,
                        preview(&last.text)
                    );
                }
            }
            Action::ExpectJson { path, op, value } => {
                let last = self.last()?;
                let json = last
                    .json
                    .as_ref()
                    .ok_or_else(|| anyhow!("the response is not JSON: {}", preview(&last.text)))?;
                let found = lookup(json, path);
                let expected = render(value.as_deref().unwrap_or(""), config, &self.vars)?;
                match (op, found) {
                    (JsonOp::Exists, Some(_)) => {}
                    (_, None) => bail!("{path} is not in the response: {}", preview(&last.text)),
                    (JsonOp::Equals, Some(v)) if as_text(v) == expected => {}
                    (JsonOp::Contains, Some(v)) if as_text(v).contains(&expected) => {}
                    (_, Some(v)) => bail!("{path} is \"{}\"", clip(&as_text(v))),
                }
            }
            Action::Save { name, path } => {
                let last = self.last()?;
                let found = last
                    .json
                    .as_ref()
                    .and_then(|json| lookup(json, path))
                    .ok_or_else(|| anyhow!("{path} is not in the response to save"))?;
                self.vars.insert(name.clone(), as_text(found));
            }
            other => bail!("{} is not an API step", other.describe()),
        }
        Ok(())
    }
}

/// Fills `{{secret:NAME}}` and `{{var:NAME}}` anywhere in the text.
pub fn render(text: &str, config: &Config, vars: &HashMap<String, String>) -> Result<String> {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find("{{") {
        let Some(len) = rest[start..].find("}}") else {
            break;
        };
        let token = &rest[start..start + len + 2];
        let inner = &token[2..token.len() - 2];
        let value = if inner.starts_with("secret:") {
            Some(config.resolve(token)?)
        } else if let Some(name) = inner.strip_prefix("var:") {
            Some(
                vars.get(name)
                    .cloned()
                    .ok_or_else(|| anyhow!("\"{name}\" was not saved by an earlier step"))?,
            )
        } else {
            None
        };
        out.push_str(&rest[..start]);
        out.push_str(value.as_deref().unwrap_or(token));
        rest = &rest[start + token.len()..];
    }
    out.push_str(rest);
    Ok(out)
}

/// Reads `data.items[0].name` style paths; an empty path or `$` is the whole body.
pub fn lookup<'a>(json: &'a Value, path: &str) -> Option<&'a Value> {
    let path = path.trim().trim_start_matches('$').trim_start_matches('.');
    let mut current = json;
    for part in path.split('.').filter(|p| !p.is_empty()) {
        let (key, indexes) = match part.find('[') {
            Some(i) => (&part[..i], &part[i..]),
            None => (part, ""),
        };
        if !key.is_empty() {
            current = current.get(key)?;
        }
        for index in indexes.split('[').filter(|s| !s.is_empty()) {
            let index: usize = index.strip_suffix(']')?.trim().parse().ok()?;
            current = current.get(index)?;
        }
    }
    Some(current)
}

fn as_text(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

fn clip(text: &str) -> String {
    let mut out: String = text.chars().take(BODY_PREVIEW).collect();
    if text.chars().count() > BODY_PREVIEW {
        out.push('…');
    }
    out
}

fn preview(text: &str) -> String {
    let text = text.trim();
    if text.is_empty() {
        "(empty body)".into()
    } else {
        clip(&text.split_whitespace().collect::<Vec<_>>().join(" "))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn looks_up_nested_paths() {
        let body =
            json!({"data":{"items":[{"name":"Ann"},{"name":"Bo","tags":["x","y"]}],"count":2}});
        assert_eq!(lookup(&body, "data.items[1].name"), Some(&json!("Bo")));
        assert_eq!(lookup(&body, "$.data.items[1].tags[0]"), Some(&json!("x")));
        assert_eq!(lookup(&body, "data.count"), Some(&json!(2)));
        assert_eq!(lookup(&body, ""), Some(&body));
        assert_eq!(lookup(&body, "data.items[5]"), None);
        assert_eq!(lookup(&json!([1, 2]), "[1]"), Some(&json!(2)));
        assert_eq!(as_text(&json!(2)), "2");
        assert_eq!(as_text(&json!(true)), "true");
    }

    #[test]
    fn fills_saved_values_and_secrets() {
        let mut config = Config::default();
        config.secrets.insert("pw".into(), "hunter2".into());
        let vars = HashMap::from([("token".to_string(), "abc".to_string())]);
        assert_eq!(
            render(
                "Bearer {{var:token}} {{secret:pw}} {{other}}",
                &config,
                &vars
            )
            .unwrap(),
            "Bearer abc hunter2 {{other}}"
        );
        assert!(render("{{var:missing}}", &config, &vars).is_err());
    }

    /// A tiny local API: POST /login returns a token and sets a cookie, GET /me needs both.
    async fn serve() -> String {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    return;
                };
                let mut buf = vec![0; 8192];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let (status, extra, body) = if req.starts_with("POST /login") {
                    if req.contains(r#""password":"hunter2""#) {
                        (
                            "200 OK",
                            "Set-Cookie: sid=s1; Path=/\r\n",
                            r#"{"data":{"token":"t-9"}}"#,
                        )
                    } else {
                        ("401 Unauthorized", "", r#"{"error":"bad password"}"#)
                    }
                } else if req.starts_with("GET /me") {
                    if req.contains("authorization: Bearer t-9") && req.contains("sid=s1") {
                        (
                            "200 OK",
                            "",
                            r#"{"user":{"name":"Ann","roles":["qa","dev"],"age":30}}"#,
                        )
                    } else {
                        ("403 Forbidden", "", r#"{"error":"no"}"#)
                    }
                } else {
                    ("404 Not Found", "", "not here")
                };
                let reply = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\n{extra}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = socket.write_all(reply.as_bytes()).await;
            }
        });
        format!("http://{addr}")
    }

    fn steps(base: &str, password: &str) -> Vec<Action> {
        let json = format!(
            r#"[
            {{"type":"request","method":"post","url":"{base}/login","headers":{{"Content-Type":"application/json"}},"body":"{{\"password\":\"{password}\"}}"}},
            {{"type":"expect_status","status":200}},
            {{"type":"save","name":"token","path":"data.token"}},
            {{"type":"request","method":"GET","url":"{base}/me","headers":{{"Authorization":"Bearer {{{{var:token}}}}"}}}},
            {{"type":"expect_status","status":200}},
            {{"type":"expect_json","path":"user.name","value":"Ann"}},
            {{"type":"expect_json","path":"user.roles","op":"contains","value":"qa"}},
            {{"type":"expect_json","path":"user.age","value":"30"}},
            {{"type":"expect_json","path":"user.email","op":"exists"}}
        ]"#
        );
        serde_json::from_str(&json).unwrap()
    }

    #[tokio::test]
    async fn runs_a_login_flow_against_a_local_api() {
        let base = serve().await;
        let config = Config::default();
        let mut http = HttpSteps::new().unwrap();
        let actions = steps(&base, "hunter2");
        for action in &actions[..8] {
            http.perform(action, &config).await.unwrap();
        }
        let missing = http.perform(&actions[8], &config).await.unwrap_err();
        assert!(missing
            .to_string()
            .contains("user.email is not in the response"));

        let mut http = HttpSteps::new().unwrap();
        let actions = steps(&base, "wrong");
        http.perform(&actions[0], &config).await.unwrap();
        let err = http.perform(&actions[1], &config).await.unwrap_err();
        assert_eq!(
            err.to_string(),
            r#"expected status 200 but got 401: {"error":"bad password"}"#
        );
    }

    #[tokio::test]
    async fn api_only_cases_play_without_a_browser() {
        let base = serve().await;
        let outcome = crate::browser::play(
            None,
            &steps(&base, "hunter2")[..8],
            &Config::default(),
            "TC-api",
        )
        .await;
        assert!(outcome.passed, "{}", outcome.message);
        let outcome =
            crate::browser::play(None, &steps(&base, "wrong"), &Config::default(), "TC-api").await;
        assert!(!outcome.passed);
        assert!(
            outcome
                .message
                .starts_with("Step 2 (Expect status 200): expected status 200 but got 401"),
            "{}",
            outcome.message
        );
        assert!(outcome.screenshot.is_none());
    }
}
