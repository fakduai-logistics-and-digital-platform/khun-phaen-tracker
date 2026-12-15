//! Link previews. The site is a static export, so Facebook, Discord and other crawlers that do not run JavaScript
//! would only ever see the generic home page. This route answers them with the task's title, status and project in
//! Open Graph tags, and sends people on to the real page. The ids are UUIDs and the page is readable without signing
//! in, so only the title, status, project, task number and workspace name are exposed; never the description or comments.
use crate::{db, http};
use serde_json::Value;
use worker::*;

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

fn clip(text: &str, limit: usize) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= limit {
        return line;
    }
    let mut out: String = line.chars().take(limit.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn status_label(status: &str) -> &str {
    match status {
        "pending" => "Pending",
        "todo" => "To do",
        "in-progress" => "In progress",
        "in-test" => "In test",
        "tested" => "Tested",
        "done" => "Done",
        other => other,
    }
}

struct Preview {
    title: String,
    description: String,
}

async fn preview(db: &D1Database, workspace: &str, id: &str) -> Result<Option<Preview>> {
    let task: Option<Value> = db::first(db, "SELECT d.payload payload,w.name workspace FROM documents d JOIN workspaces w ON w.id=d.workspace_id WHERE d.id=? AND d.workspace_id=? AND d.kind='tasks'", &[id.into(), workspace.into()]).await?;
    let Some(row) = task else { return Ok(None) };
    let payload: Value = serde_json::from_str(http::text(&row, "payload")).unwrap_or(Value::Null);
    let title = clip(http::text(&payload, "title"), 120);
    if title.is_empty() {
        return Ok(None);
    }
    let mut facts = Vec::new();
    if let Some(number) = payload["task_number"].as_i64() {
        facts.push(format!("#{number}"));
    }
    let status = http::text(&payload, "status");
    if !status.is_empty() {
        facts.push(status_label(status).to_owned());
    }
    let project = clip(http::text(&payload, "project"), 60);
    if !project.is_empty() {
        facts.push(project);
    }
    facts.push(clip(http::text(&row, "workspace"), 60));
    Ok(Some(Preview { title, description: facts.join(" · ") }))
}

fn page(title: &str, description: &str, share_url: &str, target: &str, image: &str) -> String {
    let (title, description, share_url, target, image) =
        (escape(title), escape(description), escape(share_url), escape(target), escape(image));
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>{title}</title>\
<meta name=\"description\" content=\"{description}\">\
<meta property=\"og:type\" content=\"website\"><meta property=\"og:site_name\" content=\"Khun Phaen\">\
<meta property=\"og:title\" content=\"{title}\"><meta property=\"og:description\" content=\"{description}\">\
<meta property=\"og:url\" content=\"{share_url}\"><meta property=\"og:image\" content=\"{image}\">\
<meta name=\"twitter:card\" content=\"summary\"><meta name=\"twitter:title\" content=\"{title}\">\
<meta name=\"twitter:description\" content=\"{description}\"><meta name=\"twitter:image\" content=\"{image}\">\
<meta http-equiv=\"refresh\" content=\"0;url={target}\"><link rel=\"canonical\" href=\"{share_url}\">\
<meta name=\"robots\" content=\"noindex\"></head><body><a href=\"{target}\">{title}</a></body></html>"
    )
}

pub async fn task(req: &Request, env: &Env) -> Result<Response> {
    let url = req.url()?;
    let query = |name: &str| url.query_pairs().find(|(k, _)| k == name).map(|(_, v)| v.into_owned()).unwrap_or_default();
    let (workspace, id) = (query("ws"), query("id"));
    let app = http::setting(env, "APP_URL");
    let app = app.trim_end_matches('/');
    if !valid_id(&workspace) || !valid_id(&id) {
        return http::error(400, "Workspace and task required");
    }
    let target = format!("{app}/workspaces/task/?ws={workspace}&id={id}");
    let share_url = format!("{}/share/task?ws={workspace}&id={id}", url.origin().ascii_serialization());
    // A task that is missing gets the same page as one nobody can see, so the preview does not reveal which ids exist.
    let found = preview(&env.d1("DB")?, &workspace, &id).await?;
    let (title, description) = match &found {
        Some(p) => (p.title.as_str(), p.description.as_str()),
        None => ("Khun Phaen", "Task management for your team"),
    };
    let html = page(title, description, &share_url, &target, &format!("{app}/og-image.png"));
    let response = Response::from_html(html)?;
    response.headers().set("Cache-Control", "public, max-age=300")?;
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::{clip, escape, page, valid_id};

    #[test]
    fn user_text_cannot_break_out_of_the_tags() {
        let html = page("\"><script>x</script>", "a & b", "https://w.test/share/task?ws=a&id=b", "https://a.test/x", "https://a.test/i.svg");
        assert!(!html.contains("<script>"));
        assert!(html.contains("&quot;&gt;&lt;script&gt;"));
        assert!(html.contains("a &amp; b"));
    }
    #[test]
    fn long_titles_are_clipped_on_one_line() {
        assert_eq!(clip("a\n\n b   c", 10), "a b c");
        assert_eq!(clip(&"x".repeat(200), 5).chars().count(), 5);
        assert_eq!(escape("a\nb"), "a b");
    }
    #[test]
    fn only_plain_ids_are_looked_up() {
        assert!(valid_id("938747de-9ca2-404b-beec-16c992ac0da2"));
        assert!(!valid_id("a b") && !valid_id("a'b") && !valid_id(""));
    }
}
