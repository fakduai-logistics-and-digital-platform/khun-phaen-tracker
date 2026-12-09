use crate::actions::Action;
use anyhow::{bail, Context, Result};
use serde_json::{json, Value};

#[derive(Clone)]
pub struct Api {
    http: reqwest::Client,
    base: String,
    key: String,
    pub workspace: String,
}

#[derive(Clone, Debug)]
pub struct RunInfo {
    pub id: String,
    pub name: String,
    pub status: String,
    pub total: usize,
}

#[derive(Clone, Debug)]
pub struct CaseInfo {
    pub id: String,
    pub test_no: i64,
    pub name: String,
    pub status: String,
}

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_string()
}

impl Api {
    pub fn new(base: &str, key: &str, workspace: &str) -> Api {
        Api {
            http: reqwest::Client::builder()
                .user_agent(concat!("kp-runner/", env!("CARGO_PKG_VERSION")))
                .build()
                .expect("http client"),
            base: base.trim_end_matches('/').to_string(),
            key: key.to_string(),
            workspace: workspace.to_string(),
        }
    }

    async fn send(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value> {
        let mut req = self
            .http
            .request(method, format!("{}{}", self.base, path))
            .bearer_auth(&self.key)
            .header("Accept", "application/json");
        if let Some(body) = body {
            req = req.json(&body);
        }
        let res = req.send().await.context("could not reach the server")?;
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        if !status.is_success() {
            let reason = serde_json::from_str::<Value>(&body)
                .ok()
                .and_then(|v| v["error"].as_str().map(str::to_owned))
                .unwrap_or(body);
            bail!("{} {}", status.as_u16(), reason.trim());
        }
        Ok(serde_json::from_str(&body).unwrap_or(Value::Null))
    }

    pub async fn workspaces(&self) -> Result<Vec<(String, String)>> {
        let body = self.send(reqwest::Method::GET, "/workspaces", None).await?;
        let list = body
            .as_array()
            .or_else(|| body["workspaces"].as_array())
            .or_else(|| body["data"].as_array())
            .cloned()
            .unwrap_or_default();
        Ok(list
            .iter()
            .map(|w| {
                let id = if w["id"].is_string() {
                    text(w, "id")
                } else {
                    text(w, "_id")
                };
                (id, text(w, "name"))
            })
            .filter(|(id, _)| !id.is_empty())
            .collect())
    }

    pub async fn runs(&self) -> Result<Vec<RunInfo>> {
        let path = format!("/workspaces/{}/test-runs?page=1&limit=30", self.workspace);
        let body = self.send(reqwest::Method::GET, &path, None).await?;
        Ok(body["data"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|r| RunInfo {
                id: if r["_id"].is_string() {
                    text(r, "_id")
                } else {
                    text(r, "id")
                },
                name: text(r, "name"),
                status: text(r, "status"),
                total: r["test_cases"].as_array().map_or(0, Vec::len),
            })
            .collect())
    }

    pub async fn run_cases(&self, run_id: &str) -> Result<(String, Vec<CaseInfo>)> {
        let path = format!("/workspaces/{}/test-runs/{}", self.workspace, run_id);
        let body = self.send(reqwest::Method::GET, &path, None).await?;
        let cases = body["test_cases"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|c| CaseInfo {
                id: text(c, "test_case_id"),
                test_no: c["test_case"]["test_no"].as_i64().unwrap_or(0),
                name: c["test_case"]["name"].as_str().unwrap_or("?").to_string(),
                status: text(c, "status"),
            })
            .collect();
        Ok((text(&body, "name"), cases))
    }

    pub async fn case_actions(&self, case_id: &str) -> Result<Vec<Action>> {
        let body = self
            .send(
                reqwest::Method::GET,
                &format!("/test-cases/{case_id}"),
                None,
            )
            .await?;
        if body["automation"].is_null() {
            return Ok(vec![]);
        }
        serde_json::from_value(body["automation"].clone()).context("stored automation is not valid")
    }

    /// Finds a case by its number (`12` or `TC-12`) among the workspace's cases.
    pub async fn find_case(&self, reference: &str) -> Result<CaseInfo> {
        let number = reference
            .trim()
            .trim_start_matches(|c: char| !c.is_ascii_digit())
            .parse::<i64>()
            .ok();
        let path = format!("/workspaces/{}/test-cases?limit=1000", self.workspace);
        let body = self.send(reqwest::Method::GET, &path, None).await?;
        body.as_array()
            .into_iter()
            .flatten()
            .find(|c| {
                text(c, "id") == reference.trim()
                    || number.is_some_and(|n| c["test_no"].as_i64() == Some(n))
            })
            .map(|c| CaseInfo {
                id: text(c, "id"),
                test_no: c["test_no"].as_i64().unwrap_or(0),
                name: text(c, "name"),
                status: text(c, "status"),
            })
            .with_context(|| format!("no test case matches \"{}\"", reference.trim()))
    }

    pub async fn save_actions(&self, case_id: &str, actions: &[Action]) -> Result<()> {
        let body = json!({ "automation": actions });
        self.send(
            reqwest::Method::PATCH,
            &format!("/test-cases/{case_id}/automation"),
            Some(body),
        )
        .await?;
        Ok(())
    }

    pub async fn report(
        &self,
        run_id: &str,
        case_id: &str,
        status: &str,
        note: Option<&str>,
    ) -> Result<()> {
        let path = format!(
            "/workspaces/{}/test-runs/{}/cases/{}/status",
            self.workspace, run_id, case_id
        );
        self.send(
            reqwest::Method::PATCH,
            &path,
            Some(json!({ "status": status, "note": note })),
        )
        .await?;
        Ok(())
    }
}
