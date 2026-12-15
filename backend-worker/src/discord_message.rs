//! Wording of the bot's direct messages. Names and titles are user input, so their Markdown is escaped.
use crate::http;
use serde_json::Value;
use worker::Url;

fn plain(text: &str, limit: usize) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = String::new();
    for c in line.chars().take(limit) {
        if "\\*_~`|[]()<>#".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Tasks are linked through the Worker's preview page, which gives chat apps a title to show and then sends people on to
/// the task; without a public Worker address the link goes straight to the app.
fn link(app_url: &str, share_url: &str, meta: &Value) -> Option<String> {
    let test_case = meta["source_type"] == "test_case";
    if !test_case && !share_url.is_empty() {
        let mut url = Url::parse(&format!("{}/share/task", share_url.trim_end_matches('/'))).ok()?;
        url.query_pairs_mut().append_pair("ws", http::text(meta, "workspace_id")).append_pair("id", http::text(meta, "source_id"));
        return Some(url.into());
    }
    let path = if test_case { "workspaces/test-cases/editor" } else { "workspaces/task" };
    let mut url = Url::parse(&format!("{}/{path}/", app_url.trim_end_matches('/'))).ok()?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("ws", http::text(meta, "workspace_id"));
        if test_case {
            let suite = http::text(meta, "suite_id");
            if !suite.is_empty() {
                query.append_pair("suite", suite);
            }
            query.append_pair("case", http::text(meta, "source_id"));
        } else {
            query.append_pair("id", http::text(meta, "source_id"));
        }
    }
    Some(url.into())
}

pub fn notification(locale: &str, meta: &Value, app_url: &str, share_url: &str) -> String {
    let actor = plain(http::text(meta, "actor_name"), 80);
    let title = plain(http::text(meta, "source_title"), 200);
    let mention = meta["kind"] == "mention";
    let test_case = meta["source_type"] == "test_case";
    let mut text = match (locale == "en", mention, test_case) {
        (true, true, _) => format!("**{actor}** mentioned you in “{title}”"),
        (true, false, false) => format!("**{actor}** assigned you the task “{title}”"),
        (true, false, true) => format!("**{actor}** assigned you the test case “{title}”"),
        (false, true, _) => format!("**{actor}** แท็กคุณในงาน “{title}”"),
        (false, false, false) => format!("**{actor}** มอบหมายงาน “{title}” ให้คุณ"),
        (false, false, true) => format!("**{actor}** มอบหมาย test case “{title}” ให้คุณ"),
    };
    let excerpt = plain(http::text(meta, "excerpt"), 140);
    if mention && !excerpt.is_empty() {
        text.push_str(&format!("\n> {excerpt}"));
    }
    if let Some(url) = link(app_url, share_url, meta) {
        text.push_str(&format!("\n{url}"));
    }
    text
}

pub fn code(locale: &str, code: &str) -> String {
    if locale == "en" {
        format!("Your Khun Phaen verification code is **{code}**. It expires in 10 minutes. If you did not ask for it, ignore this message.")
    } else {
        format!("รหัสยืนยัน Khun Phaen ของคุณคือ **{code}** ใช้ได้ 10 นาที หากคุณไม่ได้ขอ ไม่ต้องทำอะไร")
    }
}

#[cfg(test)]
mod tests {
    use super::notification;
    use serde_json::json;
    const APP: &str = "https://example.test/app/";
    #[test]
    fn user_text_cannot_inject_links_or_lines() {
        let meta = json!({"kind":"mention","source_type":"task","source_id":"t1","workspace_id":"w1","actor_name":"A","source_title":"[free](https://evil.test)\n# now","excerpt":"hi"});
        let text = notification("en", &meta, APP, "");
        assert!(text.contains(r"\[free\]\(https://evil.test\) \# now"));
        assert!(text.ends_with("\n> hi\nhttps://example.test/app/workspaces/task/?ws=w1&id=t1"));
    }
    #[test]
    fn tasks_link_through_the_preview_page_when_the_worker_address_is_known() {
        let task = json!({"kind":"assignment","source_type":"task","source_id":"t1","workspace_id":"w1","actor_name":"A","source_title":"T"});
        assert!(notification("en", &task, APP, "https://api.test/").ends_with("\nhttps://api.test/share/task?ws=w1&id=t1"));
        let case = json!({"kind":"assignment","source_type":"test_case","source_id":"c1","workspace_id":"w1","suite_id":"s1","actor_name":"A","source_title":"T"});
        assert!(notification("en", &case, APP, "https://api.test/").contains("/workspaces/test-cases/editor/"));
    }
    #[test]
    fn test_case_assignments_link_to_the_editor() {
        let meta = json!({"source_type":"test_case","source_id":"c1","suite_id":"s1","workspace_id":"w1","actor_name":"A","source_title":"Login"});
        let text = notification("th", &meta, APP, "");
        assert!(text.contains("มอบหมาย test case"));
        assert!(text.ends_with("/app/workspaces/test-cases/editor/?ws=w1&suite=s1&case=c1"));
        assert!(!notification("th", &meta, "", "").contains("http"));
    }
}
