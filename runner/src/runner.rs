use crate::{
    actions::Action,
    api::Api,
    browser::{play, Recording, Session},
    config::Config,
};
use anyhow::{bail, Result};
use std::time::Duration;
use tokio::sync::{mpsc::UnboundedSender, oneshot};

pub enum RunEvent {
    Started(usize),
    Finished {
        index: usize,
        passed: bool,
        message: String,
    },
    Skipped(usize),
    Log(String),
    Done {
        passed: usize,
        failed: usize,
        skipped: usize,
    },
}

/// Plays every recorded case of a run and reports each result to the server as it finishes.
pub async fn execute_run(
    api: &Api,
    config: &Config,
    run_id: &str,
    headed: bool,
    events: UnboundedSender<RunEvent>,
) -> Result<()> {
    let (_, cases) = api.run_cases(run_id).await?;
    // Started on the first case with browser steps, so an API-only run never needs Chrome.
    let mut session: Option<Session> = None;
    let (mut passed, mut failed, mut skipped) = (0, 0, 0);
    for (index, case) in cases.iter().enumerate() {
        let actions = match api.case_actions(&case.id).await {
            Ok(a) => a,
            Err(e) => {
                let _ = events.send(RunEvent::Log(format!(
                    "TC-{}: could not load steps ({e})",
                    case.test_no
                )));
                vec![]
            }
        };
        if actions.is_empty() {
            skipped += 1;
            let _ = events.send(RunEvent::Skipped(index));
            continue;
        }
        let _ = events.send(RunEvent::Started(index));
        if session.is_none() && actions.iter().any(Action::needs_browser) {
            session = Some(Session::launch(headed).await?);
        }
        let label = format!("TC-{}", case.test_no);
        let outcome = play(session.as_ref(), &actions, config, &label).await;
        let (status, note) = if outcome.passed {
            ("passed", None)
        } else {
            ("failed", Some(outcome.message.as_str()))
        };
        if let Err(e) = api.report(run_id, &case.id, status, note).await {
            let _ = events.send(RunEvent::Log(format!(
                "TC-{}: could not report the result ({e})",
                case.test_no
            )));
        }
        if outcome.passed {
            passed += 1;
        } else {
            failed += 1;
            if let Some(path) = &outcome.screenshot {
                let _ = events.send(RunEvent::Log(format!(
                    "TC-{}: screenshot {}",
                    case.test_no,
                    path.display()
                )));
            }
        }
        let _ = events.send(RunEvent::Finished {
            index,
            passed: outcome.passed,
            message: outcome.message,
        });
    }
    if let Some(session) = session {
        session.close().await;
    }
    let _ = events.send(RunEvent::Done {
        passed,
        failed,
        skipped,
    });
    Ok(())
}

pub enum RecordEvent {
    Ready,
    Count(usize),
    Saved(usize),
    Cancelled,
}

/// Records in a visible browser until `finish` yields true (save) or false (discard).
pub async fn record_case(
    api: &Api,
    case_id: &str,
    url: &str,
    events: UnboundedSender<RecordEvent>,
    finish: oneshot::Receiver<bool>,
) -> Result<()> {
    let session = Session::launch(true).await?;
    let recording = match Recording::start(&session, url).await {
        Ok(r) => r,
        Err(e) => {
            session.close().await;
            return Err(e);
        }
    };
    let _ = events.send(RecordEvent::Ready);
    tokio::pin!(finish);
    let mut tick = tokio::time::interval(Duration::from_millis(500));
    let save = loop {
        tokio::select! {
            decision = &mut finish => break decision.unwrap_or(false),
            _ = tick.tick() => { let _ = events.send(RecordEvent::Count(recording.snapshot().len())); }
        }
    };
    let actions = recording.finish().await;
    session.close().await;
    if !save {
        let _ = events.send(RecordEvent::Cancelled);
        return Ok(());
    }
    if actions.len() < 2 {
        bail!("nothing was recorded: click or type in the browser before finishing");
    }
    api.save_actions(case_id, &actions).await?;
    let _ = events.send(RecordEvent::Saved(actions.len()));
    Ok(())
}

pub async fn record_cli(api: &Api, reference: &str, url: &str) -> Result<()> {
    let case = api.find_case(reference).await?;
    println!(
        "Recording TC-{} \"{}\". Use the browser window; Alt+click adds a check.",
        case.test_no, case.name
    );
    println!("Press Enter here when you are done (Ctrl+C to discard).");
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let (finish_tx, finish_rx) = oneshot::channel();
    tokio::spawn(async move {
        let mut line = String::new();
        let _ = std::io::stdin().read_line(&mut line);
        let _ = finish_tx.send(true);
    });
    let printer = tokio::spawn(async move {
        while let Some(event) = rx.recv().await {
            if let RecordEvent::Saved(n) = event {
                println!("Saved {n} steps to the test case.");
            }
        }
    });
    let result = record_case(api, &case.id, url, tx, finish_rx).await;
    let _ = printer.await;
    result
}

pub async fn run_cli(api: &Api, config: &Config, run_id: &str, headed: bool) -> Result<()> {
    let (name, cases) = api.run_cases(run_id).await?;
    println!("Run \"{name}\" ({} cases)", cases.len());
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let printer = tokio::spawn(async move {
        let mut failed = 0;
        while let Some(event) = rx.recv().await {
            match event {
                RunEvent::Started(i) => println!("… case {}", i + 1),
                RunEvent::Finished {
                    index,
                    passed,
                    message,
                } => {
                    println!(
                        "{} case {} {}",
                        if passed { "PASS" } else { "FAIL" },
                        index + 1,
                        if passed { "" } else { &message }
                    );
                }
                RunEvent::Skipped(i) => println!("skip case {} (no recording)", i + 1),
                RunEvent::Log(line) => println!("  {line}"),
                RunEvent::Done {
                    passed,
                    failed: f,
                    skipped,
                } => {
                    failed = f;
                    println!("{passed} passed, {f} failed, {skipped} skipped");
                }
            }
        }
        failed
    });
    execute_run(api, config, run_id, headed, tx).await?;
    if printer.await.unwrap_or(1) > 0 {
        std::process::exit(1);
    }
    Ok(())
}
