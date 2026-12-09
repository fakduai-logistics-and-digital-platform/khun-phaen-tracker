use crate::{
    actions::{push_merged, Action},
    config::Config,
    http_steps::HttpSteps,
};
use anyhow::{anyhow, bail, Context, Result};
use chromiumoxide::{
    browser::{Browser, BrowserConfig},
    cdp::{
        browser_protocol::{network::ClearBrowserCookiesParams, page::CaptureScreenshotFormat},
        js_protocol::runtime::{AddBindingParams, EventBindingCalled},
    },
    detection::{default_executable, DetectionOptions},
    page::{Page, ScreenshotParams},
};
use futures::StreamExt;
use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::{task::JoinHandle, time::sleep};

const RECORDER_JS: &str = include_str!("recorder.js");
const STEP_TIMEOUT: Duration = Duration::from_secs(10);
// A cold first start (new profile, Rosetta, slow Windows disks) can take longer than the library's 20 s default.
const BROWSER_START_TIMEOUT: Duration = Duration::from_secs(60);

pub struct Session {
    pub browser: Browser,
    driver: JoinHandle<()>,
}

impl Session {
    pub async fn launch(headed: bool) -> Result<Session> {
        let exe = default_executable(DetectionOptions {
            msedge: true,
            unstable: false,
        })
        .map_err(|e| {
            anyhow!("Google Chrome or Microsoft Edge was not found on this computer ({e})")
        })?;
        let mut builder = BrowserConfig::builder()
            .chrome_executable(exe)
            .window_size(1280, 800)
            .viewport(None)
            .launch_timeout(BROWSER_START_TIMEOUT);
        if headed {
            builder = builder.with_head();
        }
        let config = builder.build().map_err(|e| anyhow!(e))?;
        let (browser, mut handler) = Browser::launch(config)
            .await
            .context("could not start the browser")?;
        let driver = tokio::spawn(async move { while handler.next().await.is_some() {} });
        Ok(Session { browser, driver })
    }

    pub async fn close(mut self) {
        let _ = self.browser.close().await;
        let _ = self.browser.wait().await;
        self.driver.abort();
    }
}

pub struct Recording {
    page: Page,
    actions: Arc<Mutex<Vec<Action>>>,
}

impl Recording {
    pub async fn start(session: &Session, url: &str) -> Result<Recording> {
        let page = session.browser.new_page("about:blank").await?;
        page.execute(AddBindingParams::new("kpEvent")).await?;
        page.evaluate_on_new_document(RECORDER_JS).await?;
        let mut events = page.event_listener::<EventBindingCalled>().await?;
        let actions = Arc::new(Mutex::new(vec![Action::Goto {
            url: url.to_string(),
        }]));
        let sink = actions.clone();
        tokio::spawn(async move {
            while let Some(event) = events.next().await {
                if event.name != "kpEvent" {
                    continue;
                }
                if let Ok(action) = serde_json::from_str::<Action>(&event.payload) {
                    if let Ok(mut list) = sink.lock() {
                        push_merged(&mut list, action);
                    }
                }
            }
        });
        page.goto(url)
            .await
            .with_context(|| format!("could not open {url}"))?;
        Ok(Recording { page, actions })
    }

    pub fn snapshot(&self) -> Vec<Action> {
        self.actions.lock().map(|l| l.clone()).unwrap_or_default()
    }

    pub async fn finish(self) -> Vec<Action> {
        let actions = self.snapshot();
        let _ = self.page.close().await;
        actions
    }
}

/// Re-evaluates `probe` until it returns true or the step timeout passes.
async fn poll_true(page: &Page, probe: &str) -> Result<bool> {
    let started = Instant::now();
    loop {
        if page
            .evaluate(probe)
            .await
            .ok()
            .and_then(|v| v.into_value::<bool>().ok())
            .unwrap_or(false)
        {
            return Ok(true);
        }
        if started.elapsed() > STEP_TIMEOUT {
            return Ok(false);
        }
        sleep(Duration::from_millis(250)).await;
    }
}

async fn find(page: &Page, selector: &str) -> Result<chromiumoxide::element::Element> {
    let started = Instant::now();
    loop {
        match page.find_element(selector).await {
            Ok(el) => return Ok(el),
            Err(_) if started.elapsed() < STEP_TIMEOUT => sleep(Duration::from_millis(250)).await,
            Err(_) => bail!("element not found: {selector}"),
        }
    }
}

fn js(text: &str) -> String {
    serde_json::to_string(text).unwrap_or_else(|_| "\"\"".into())
}

async fn perform(page: &Page, action: &Action, config: &Config) -> Result<()> {
    match action {
        Action::Goto { url } => {
            page.goto(url.as_str())
                .await
                .with_context(|| format!("could not open {url}"))?;
        }
        Action::Click { selector, .. } => {
            find(page, selector)
                .await?
                .click()
                .await
                .context("click failed")?;
            sleep(Duration::from_millis(300)).await;
        }
        Action::Fill { selector, value } => {
            let value = config.resolve(value)?;
            let el = find(page, selector).await?;
            el.click().await.context("could not focus the field")?;
            el.call_js_fn(
                "function(){ this.value=''; this.dispatchEvent(new Event('input',{bubbles:true})); }",
                false,
            )
            .await?;
            el.type_str(&value).await.context("typing failed")?;
        }
        Action::Select { selector, value } => {
            let el = find(page, selector).await?;
            let script = format!(
                "function(){{ this.value={}; this.dispatchEvent(new Event('input',{{bubbles:true}})); this.dispatchEvent(new Event('change',{{bubbles:true}})); }}",
                js(value)
            );
            el.call_js_fn(script, false).await?;
        }
        Action::Press { key, selector } => {
            let target = selector.as_deref().unwrap_or("body");
            find(page, target)
                .await?
                .press_key(key.as_str())
                .await
                .context("key press failed")?;
            sleep(Duration::from_millis(300)).await;
        }
        Action::ExpectText { text } => {
            let probe = format!(
                "!!document.body && document.body.innerText.includes({})",
                js(text)
            );
            if !poll_true(page, &probe).await? {
                bail!("text not found on the page: \"{text}\"");
            }
        }
        Action::ExpectUrl { contains } => {
            let probe = format!("location.href.includes({})", js(contains));
            if !poll_true(page, &probe).await? {
                bail!("the address does not contain \"{contains}\"");
            }
        }
        Action::Wait { ms } => sleep(Duration::from_millis(*ms)).await,
        other => bail!("{} is not a browser step", other.describe()),
    }
    Ok(())
}

pub struct Outcome {
    pub passed: bool,
    pub message: String,
    pub screenshot: Option<std::path::PathBuf>,
}

/// Plays one case: browser steps in a fresh page with cleared cookies, API steps with a fresh cookie jar.
/// A failure carries the step that broke, and a screenshot when a page was open.
pub async fn play(
    session: Option<&Session>,
    actions: &[Action],
    config: &Config,
    label: &str,
) -> Outcome {
    let failed = |message: String| Outcome {
        passed: false,
        message,
        screenshot: None,
    };
    let mut http = match HttpSteps::new() {
        Ok(h) => h,
        Err(e) => return failed(format!("could not prepare API requests: {e}")),
    };
    let page = match session {
        Some(session) if actions.iter().any(Action::needs_browser) => {
            match session.browser.new_page("about:blank").await {
                Ok(p) => {
                    let _ = p.execute(ClearBrowserCookiesParams::default()).await;
                    Some(p)
                }
                Err(e) => return failed(format!("browser error: {e}")),
            }
        }
        _ => None,
    };
    let mut failure = None;
    for (index, action) in actions.iter().enumerate() {
        let result = match (&page, action.needs_browser()) {
            (_, false) => http.perform(action, config).await,
            (Some(page), true) => perform(page, action, config).await,
            (None, true) => Err(anyhow!("the browser is not running")),
        };
        if let Err(e) = result {
            failure = Some(format!("Step {} ({}): {e}", index + 1, action.describe()));
            break;
        }
    }
    let outcome = match failure {
        None => Outcome {
            passed: true,
            message: "passed".into(),
            screenshot: None,
        },
        Some(message) => Outcome {
            passed: false,
            message,
            screenshot: match &page {
                Some(page) => screenshot(page, label).await,
                None => None,
            },
        },
    };
    if let Some(page) = page {
        let _ = page.close().await;
    }
    outcome
}

async fn screenshot(page: &Page, label: &str) -> Option<std::path::PathBuf> {
    let bytes = page
        .screenshot(
            ScreenshotParams::builder()
                .format(CaptureScreenshotFormat::Png)
                .build(),
        )
        .await
        .ok()?;
    let dir = std::env::temp_dir().join("kp-runner");
    std::fs::create_dir_all(&dir).ok()?;
    let file = dir.join(format!(
        "{}.png",
        label.replace(|c: char| !c.is_alphanumeric(), "_")
    ));
    std::fs::write(&file, bytes).ok()?;
    Some(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"<!doctype html><title>t</title>
<input id="email" type="email"><input id="pw" type="password">
<select id="role"><option value="a">A</option><option value="b">B</option></select>
<button id="go" onclick="document.getElementById('out').textContent='Welcome '+document.getElementById('email').value">Sign in</button>
<p id="out"></p>"#;

    // Needs Chrome or Edge installed: cargo test -- --ignored
    #[tokio::test]
    #[ignore]
    async fn records_a_form_and_plays_it_back() {
        let dir = std::env::temp_dir().join("kp-runner-test");
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("form.html");
        std::fs::write(&file, PAGE).unwrap();
        let url = format!("file://{}", file.display());

        let session = Session::launch(false).await.unwrap();
        let recording = Recording::start(&session, &url).await.unwrap();
        let page = &recording.page;
        let email = page.find_element("#email").await.unwrap();
        email.click().await.unwrap();
        email.type_str("ann@example.com").await.unwrap();
        let pw = page.find_element("#pw").await.unwrap();
        pw.click().await.unwrap();
        pw.type_str("hunter2").await.unwrap();
        page.find_element("#go")
            .await
            .unwrap()
            .click()
            .await
            .unwrap();
        sleep(Duration::from_millis(500)).await;
        let actions = recording.finish().await;

        assert_eq!(actions[0], Action::Goto { url: url.clone() });
        assert!(actions.contains(&Action::Fill {
            selector: "#email".into(),
            value: "ann@example.com".into()
        }));
        assert!(actions.contains(&Action::Fill {
            selector: "#pw".into(),
            value: "{{secret:password}}".into()
        }));
        assert!(actions
            .iter()
            .any(|a| matches!(a, Action::Click { selector, .. } if selector == "#go")));
        assert!(!actions
            .iter()
            .any(|a| matches!(a, Action::Fill { value, .. } if value == "hunter2")));

        let mut config = Config::default();
        config.secrets.insert("password".into(), "hunter2".into());
        let mut replay = actions.clone();
        replay.push(Action::ExpectText {
            text: "Welcome ann@example.com".into(),
        });
        let ok = play(Some(&session), &replay, &config, "TC-1").await;
        assert!(ok.passed, "{}", ok.message);

        replay.push(Action::ExpectText {
            text: "Never shown".into(),
        });
        let bad = play(Some(&session), &replay, &config, "TC-1-fail").await;
        assert!(!bad.passed);
        assert!(bad.message.contains("Never shown"), "{}", bad.message);
        assert!(bad.screenshot.is_some());
        session.close().await;
    }
}
