use crate::{auth::User, db, documents::Document, http, records, workspaces};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;
use worker::*;

const PAGE: i64 = 200;
const KEPT: i64 = 1000;
const MAX_WAIT_SECONDS: u64 = 25;
const POLL: Duration = Duration::from_secs(2);
/// A task without a priority ranks like "medium", so a board that never sets priorities still works.
const PRIORITY_RANK: &str = "CASE json_extract(d.payload,'$.priority') WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'low' THEN 3 ELSE 2 END";

#[derive(Deserialize)]
struct Event {
    seq: i64,
    kind: String,
    task_id: String,
    task_number: Option<i64>,
    project: Option<String>,
    from_status: Option<String>,
    to_status: Option<String>,
    author: Option<String>,
    at: String,
}

impl Event {
    fn json(&self) -> Value {
        let mut out = json!({
            "id": self.seq.to_string(),
            "at": self.at,
            "kind": self.kind,
            "task_id": self.task_id,
            "task_number": self.task_number,
            "project": self.project.as_deref().unwrap_or_default(),
        });
        for (key, value) in [
            ("from", &self.from_status),
            ("to", &self.to_status),
            ("author", &self.author),
        ] {
            if let Some(v) = value {
                out[key] = json!(v);
            }
        }
        out
    }
}

#[derive(Deserialize)]
struct Bounds {
    newest: Option<i64>,
    oldest: Option<i64>,
    kept: i64,
}

/// The cursor names no event of this workspace any more: it is ahead of every event, or older events were pruned past it.
fn is_stale(since: i64, newest_anywhere: i64, b: &Bounds) -> bool {
    since > newest_anywhere
        || (since > 0 && b.kept >= KEPT && b.oldest.is_some_and(|oldest| oldest > since))
}

/// GET /api/workspaces/:id/events?since=<cursor>&wait=<seconds>&project=<name>
pub async fn feed(req: &Request, env: &Env, user: &User, workspace: &str) -> Result<Response> {
    let Some(w) = workspaces::access(env, user, workspace).await? else {
        return http::error(403, "Access denied");
    };
    let q = records::query(req)?;
    let db = env.d1("DB")?;
    let newest: Option<Value> =
        db::first(&db, "SELECT COALESCE(MAX(seq),0) seq FROM task_events", &[]).await?;
    let newest = newest.and_then(|v| v["seq"].as_i64()).unwrap_or(0);
    let Some(since) = q.get("since").map(|s| s.parse::<i64>()) else {
        return http::ok(json!({"success":true,"events":[],"last":newest.to_string()}));
    };
    let Ok(since) = since.map(|s| s.max(0)) else {
        return http::error(400, "since must be a cursor from an earlier reply");
    };
    let bounds: Option<Bounds> = db::first(
        &db,
        "SELECT MAX(seq) newest,MIN(seq) oldest,COUNT(*) kept FROM task_events WHERE workspace_id=?",
        &[w.id.clone().into()],
    )
    .await?;
    if bounds.as_ref().is_some_and(|b| is_stale(since, newest, b)) {
        return http::ok(
            json!({"success":true,"events":[],"last":newest.to_string(),"reset":true}),
        );
    }
    let project = q.get("project").filter(|p| !p.is_empty()).cloned();
    let wait = q
        .get("wait")
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(0)
        .min(MAX_WAIT_SECONDS);
    let deadline = Date::now().as_millis() + wait * 1000;
    let mut sql = "SELECT seq,kind,task_id,task_number,project,from_status,to_status,author,at FROM task_events WHERE workspace_id=? AND seq>?".to_owned();
    let mut args = vec![w.id.clone().into(), since.into()];
    if let Some(p) = &project {
        sql.push_str(" AND project=?");
        args.push(p.clone().into());
    }
    sql.push_str(" ORDER BY seq LIMIT ?");
    args.push(PAGE.into());
    loop {
        let events: Vec<Event> = db::all(&db, &sql, &args).await?;
        if let Some(last) = events.last() {
            let last = last.seq.to_string();
            let events: Vec<Value> = events.iter().map(Event::json).collect();
            return http::ok(json!({"success":true,"events":events,"last":last}));
        }
        if Date::now().as_millis() >= deadline {
            // Nothing new for this filter: move the cursor past events of other projects so they are not scanned again.
            let last = bounds.and_then(|b| b.newest).unwrap_or(since).max(since);
            return http::ok(json!({"success":true,"events":[],"last":last.to_string()}));
        }
        Delay::from(POLL).await;
    }
}

/// GET /api/workspaces/:id/tasks/next?project=<name>: the open "todo" task the caller should take first.
/// It is assigned to the caller or to nobody, ordered by priority, then due date, then task number.
pub async fn next_task(req: &Request, env: &Env, user: &User, workspace: &str) -> Result<Response> {
    let Some(w) = workspaces::access(env, user, workspace).await? else {
        return http::error(403, "Access denied");
    };
    let q = records::query(req)?;
    let mut sql = String::from(
        "SELECT d.payload FROM documents d WHERE d.workspace_id=? AND d.kind='tasks' \
         AND json_extract(d.payload,'$.status')='todo' AND COALESCE(json_extract(d.payload,'$.is_archived'),0)=0 \
         AND (NOT EXISTS(SELECT 1 FROM task_assignees t WHERE t.task_id=d.id) \
          OR d.id IN(SELECT t.task_id FROM task_assignees t JOIN documents a ON a.id=t.assignee_id \
           WHERE t.workspace_id=d.workspace_id AND a.kind='assignees' AND json_extract(a.payload,'$.user_id')=?))"
    );
    let mut args = vec![w.id.clone().into(), user.id.clone().into()];
    if let Some(p) = q.get("project").filter(|p| !p.is_empty()) {
        sql.push_str(" AND json_extract(d.payload,'$.project')=?");
        args.push(p.clone().into());
    }
    sql.push_str(&format!(
        " ORDER BY {PRIORITY_RANK},COALESCE(NULLIF(json_extract(d.payload,'$.due_date'),''),'9999'),json_extract(d.payload,'$.task_number') LIMIT 1"
    ));
    let row: Option<Document> = db::first(&env.d1("DB")?, &sql, &args).await?;
    match row {
        Some(row) => {
            http::ok(json!({"success":true,"task":serde_json::from_str::<Value>(&row.payload)?}))
        }
        None => http::ok(json!({"success":true,"task":null,"message":"No open todo task for you"})),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bounds(oldest: i64, kept: i64) -> Bounds {
        Bounds {
            newest: Some(oldest + kept),
            oldest: Some(oldest),
            kept,
        }
    }

    #[test]
    fn cursor_ahead_of_every_event_is_stale() {
        assert!(is_stale(50, 40, &bounds(1, 10)));
        assert!(!is_stale(40, 40, &bounds(1, 10)));
    }

    #[test]
    fn cursor_is_stale_only_once_events_after_it_were_pruned() {
        assert!(!is_stale(0, 5000, &bounds(1, 999)));
        assert!(!is_stale(0, 5000, &bounds(400, KEPT)));
        assert!(!is_stale(400, 5000, &bounds(400, KEPT)));
        assert!(is_stale(300, 5000, &bounds(400, KEPT)));
    }
}
