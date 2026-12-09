use crate::{
    api::{Api, CaseInfo, RunInfo},
    config::Config,
    runner::{execute_run, record_case, RecordEvent, RunEvent},
};
use anyhow::Result;
use crossterm::event::{self, Event, KeyCode, KeyEvent, KeyEventKind, KeyModifiers};
use ratatui::{
    layout::{Constraint, Direction, Layout, Rect},
    style::{Color, Modifier, Style},
    text::{Line, Span},
    widgets::{Block, Borders, List, ListItem, ListState, Paragraph, Wrap},
    DefaultTerminal, Frame,
};
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};

enum Msg {
    Workspaces(Result<Vec<(String, String)>>),
    Runs(Result<Vec<RunInfo>>),
    Cases(Result<(String, Vec<CaseInfo>)>),
    Run(RunEvent),
    Record(RecordEvent),
    RecordFailed(String),
    CaseFound(Result<CaseInfo>),
}

#[derive(PartialEq)]
enum Screen {
    Setup,
    Workspaces,
    Runs,
    Run,
    RecordForm,
    Recording,
}

struct App {
    config: Config,
    api: Option<Api>,
    screen: Screen,
    tx: mpsc::UnboundedSender<Msg>,
    message: String,
    busy: bool,
    quit: bool,
    url_input: String,
    key_input: String,
    field: usize,
    workspaces: Vec<(String, String)>,
    workspace_state: ListState,
    runs: Vec<RunInfo>,
    runs_state: ListState,
    run: Option<RunInfo>,
    cases: Vec<CaseInfo>,
    marks: Vec<String>,
    case_state: ListState,
    log: Vec<String>,
    running: bool,
    headed: bool,
    case_input: String,
    start_url: String,
    rec_case: Option<CaseInfo>,
    rec_steps: usize,
    rec_ready: bool,
    rec_finish: Option<oneshot::Sender<bool>>,
}

fn select(state: &mut ListState, len: usize, delta: i32) {
    if len == 0 {
        return;
    }
    let current = state.selected().unwrap_or(0) as i32;
    state.select(Some((current + delta).rem_euclid(len as i32) as usize));
}

impl App {
    fn new(config: Config, tx: mpsc::UnboundedSender<Msg>) -> App {
        let api = config
            .ready()
            .then(|| Api::new(&config.api_url, &config.api_key, &config.workspace_id));
        let screen = if api.is_some() {
            Screen::Runs
        } else {
            Screen::Setup
        };
        App {
            url_input: config.api_url.clone(),
            key_input: config.api_key.clone(),
            config,
            api,
            screen,
            tx,
            message: String::new(),
            busy: false,
            quit: false,
            field: 1,
            workspaces: vec![],
            workspace_state: ListState::default(),
            runs: vec![],
            runs_state: ListState::default(),
            run: None,
            cases: vec![],
            marks: vec![],
            case_state: ListState::default(),
            log: vec![],
            running: false,
            headed: false,
            case_input: String::new(),
            start_url: String::new(),
            rec_case: None,
            rec_steps: 0,
            rec_ready: false,
            rec_finish: None,
        }
    }

    fn load_runs(&mut self) {
        let Some(api) = self.api.clone() else { return };
        self.busy = true;
        let tx = self.tx.clone();
        tokio::spawn(async move {
            let _ = tx.send(Msg::Runs(api.runs().await));
        });
    }

    fn load_workspaces(&mut self, api: Api) {
        self.busy = true;
        let tx = self.tx.clone();
        tokio::spawn(async move {
            let _ = tx.send(Msg::Workspaces(api.workspaces().await));
        });
    }

    fn open_run(&mut self, run: RunInfo) {
        let Some(api) = self.api.clone() else { return };
        self.busy = true;
        self.run = Some(run.clone());
        let tx = self.tx.clone();
        tokio::spawn(async move {
            let _ = tx.send(Msg::Cases(api.run_cases(&run.id).await));
        });
    }

    fn start_run(&mut self) {
        let (Some(api), Some(run)) = (self.api.clone(), self.run.clone()) else {
            return;
        };
        if self.running {
            return;
        }
        self.running = true;
        self.log.clear();
        self.marks = vec![String::new(); self.cases.len()];
        let (config, headed, tx) = (self.config.clone(), self.headed, self.tx.clone());
        tokio::spawn(async move {
            let (events, mut rx) = mpsc::unbounded_channel();
            let forward = tx.clone();
            tokio::spawn(async move {
                while let Some(e) = rx.recv().await {
                    let _ = forward.send(Msg::Run(e));
                }
            });
            if let Err(e) = execute_run(&api, &config, &run.id, headed, events).await {
                let _ = tx.send(Msg::Run(RunEvent::Log(format!("Run stopped: {e}"))));
                let _ = tx.send(Msg::Run(RunEvent::Done {
                    passed: 0,
                    failed: 0,
                    skipped: 0,
                }));
            }
        });
    }

    fn find_case(&mut self) {
        let Some(api) = self.api.clone() else { return };
        if self.case_input.trim().is_empty() || self.start_url.trim().is_empty() {
            self.message = "Enter a test case number and a start page".into();
            return;
        }
        self.busy = true;
        let (reference, tx) = (self.case_input.clone(), self.tx.clone());
        tokio::spawn(async move {
            let _ = tx.send(Msg::CaseFound(api.find_case(&reference).await));
        });
    }

    fn begin_recording(&mut self, case: CaseInfo) {
        let Some(api) = self.api.clone() else { return };
        let (finish_tx, finish_rx) = oneshot::channel();
        self.rec_finish = Some(finish_tx);
        self.rec_case = Some(case.clone());
        self.rec_steps = 0;
        self.rec_ready = false;
        self.screen = Screen::Recording;
        let (url, tx) = (self.start_url.trim().to_string(), self.tx.clone());
        tokio::spawn(async move {
            let (events, mut rx) = mpsc::unbounded_channel();
            let forward = tx.clone();
            tokio::spawn(async move {
                while let Some(e) = rx.recv().await {
                    let _ = forward.send(Msg::Record(e));
                }
            });
            if let Err(e) = record_case(&api, &case.id, &url, events, finish_rx).await {
                let _ = tx.send(Msg::RecordFailed(e.to_string()));
            }
        });
    }

    fn on_msg(&mut self, msg: Msg) {
        match msg {
            Msg::Workspaces(result) => {
                self.busy = false;
                match result {
                    Ok(list) if !list.is_empty() => {
                        self.workspaces = list;
                        self.workspace_state.select(Some(0));
                        self.screen = Screen::Workspaces;
                        self.message.clear();
                    }
                    Ok(_) => self.message = "No workspaces found for this key".into(),
                    Err(e) => {
                        self.message = format!("Sign-in failed: {e}");
                        self.screen = Screen::Setup;
                    }
                }
            }
            Msg::Runs(result) => {
                self.busy = false;
                match result {
                    Ok(list) => {
                        self.runs = list;
                        if self.runs_state.selected().is_none() && !self.runs.is_empty() {
                            self.runs_state.select(Some(0));
                        }
                        self.message.clear();
                    }
                    Err(e) => self.message = format!("Could not load runs: {e}"),
                }
            }
            Msg::Cases(result) => {
                self.busy = false;
                match result {
                    Ok((_, cases)) => {
                        self.marks = vec![String::new(); cases.len()];
                        self.cases = cases;
                        self.case_state.select(Some(0));
                        self.screen = Screen::Run;
                        self.log.clear();
                        self.message.clear();
                    }
                    Err(e) => self.message = format!("Could not open the run: {e}"),
                }
            }
            Msg::Run(event) => match event {
                RunEvent::Started(i) => {
                    if let Some(m) = self.marks.get_mut(i) {
                        *m = "running".into();
                    }
                }
                RunEvent::Finished {
                    index,
                    passed,
                    message,
                } => {
                    if let Some(m) = self.marks.get_mut(index) {
                        *m = if passed {
                            "passed".into()
                        } else {
                            "failed".into()
                        };
                    }
                    if !passed {
                        self.log.push(format!(
                            "TC-{}: {message}",
                            self.cases.get(index).map_or(0, |c| c.test_no)
                        ));
                    }
                }
                RunEvent::Skipped(i) => {
                    if let Some(m) = self.marks.get_mut(i) {
                        *m = "no recording".into();
                    }
                }
                RunEvent::Log(line) => self.log.push(line),
                RunEvent::Done {
                    passed,
                    failed,
                    skipped,
                } => {
                    self.running = false;
                    self.message = format!(
                        "Done: {passed} passed, {failed} failed, {skipped} without recording"
                    );
                }
            },
            Msg::Record(event) => match event {
                RecordEvent::Ready => self.rec_ready = true,
                RecordEvent::Count(n) => self.rec_steps = n,
                RecordEvent::Saved(n) => {
                    self.message =
                        format!("Saved {n} steps. Run the case from a test run to try it.");
                    self.screen = Screen::Runs;
                    self.rec_finish = None;
                }
                RecordEvent::Cancelled => {
                    self.message = "Recording discarded".into();
                    self.screen = Screen::Runs;
                    self.rec_finish = None;
                }
            },
            Msg::RecordFailed(e) => {
                self.message = format!("Recording failed: {e}");
                self.screen = Screen::RecordForm;
                self.rec_finish = None;
            }
            Msg::CaseFound(result) => {
                self.busy = false;
                match result {
                    Ok(case) => self.begin_recording(case),
                    Err(e) => self.message = e.to_string(),
                }
            }
        }
    }

    fn on_key(&mut self, key: KeyEvent) {
        if key.modifiers.contains(KeyModifiers::CONTROL) && key.code == KeyCode::Char('c') {
            self.quit = true;
            return;
        }
        match self.screen {
            Screen::Setup => self.key_setup(key),
            Screen::Workspaces => self.key_workspaces(key),
            Screen::Runs => self.key_runs(key),
            Screen::Run => self.key_run(key),
            Screen::RecordForm => self.key_record_form(key),
            Screen::Recording => match key.code {
                KeyCode::Enter => {
                    if let Some(tx) = self.rec_finish.take() {
                        let _ = tx.send(true);
                        self.message = "Saving…".into();
                    }
                }
                KeyCode::Esc => {
                    if let Some(tx) = self.rec_finish.take() {
                        let _ = tx.send(false);
                    }
                }
                _ => {}
            },
        }
    }

    fn type_into(buffer: &mut String, key: KeyEvent) {
        match key.code {
            KeyCode::Char(c) if !key.modifiers.contains(KeyModifiers::CONTROL) => buffer.push(c),
            KeyCode::Backspace => {
                buffer.pop();
            }
            _ => {}
        }
    }

    fn key_setup(&mut self, key: KeyEvent) {
        match key.code {
            KeyCode::Esc => self.quit = true,
            KeyCode::Tab | KeyCode::Up | KeyCode::Down => self.field = 1 - self.field,
            KeyCode::Enter => {
                if self.key_input.trim().is_empty() {
                    self.message = "Paste your API key first".into();
                    return;
                }
                self.config.api_url = self.url_input.trim().to_string();
                self.config.api_key = self.key_input.trim().to_string();
                self.config.workspace_id.clear();
                let _ = self.config.save();
                let api = Api::new(&self.config.api_url, &self.config.api_key, "");
                self.load_workspaces(api);
            }
            _ => Self::type_into(
                if self.field == 0 {
                    &mut self.url_input
                } else {
                    &mut self.key_input
                },
                key,
            ),
        }
    }

    fn key_workspaces(&mut self, key: KeyEvent) {
        match key.code {
            KeyCode::Esc => {
                self.screen = if self.api.is_some() {
                    Screen::Runs
                } else {
                    Screen::Setup
                }
            }
            KeyCode::Up => select(&mut self.workspace_state, self.workspaces.len(), -1),
            KeyCode::Down => select(&mut self.workspace_state, self.workspaces.len(), 1),
            KeyCode::Enter => {
                if let Some((id, _)) = self
                    .workspace_state
                    .selected()
                    .and_then(|i| self.workspaces.get(i))
                    .cloned()
                {
                    self.config.workspace_id = id;
                    let _ = self.config.save();
                    self.api = Some(Api::new(
                        &self.config.api_url,
                        &self.config.api_key,
                        &self.config.workspace_id,
                    ));
                    self.runs.clear();
                    self.screen = Screen::Runs;
                    self.load_runs();
                }
            }
            _ => {}
        }
    }

    fn key_runs(&mut self, key: KeyEvent) {
        match key.code {
            KeyCode::Char('q') | KeyCode::Esc => self.quit = true,
            KeyCode::Up => select(&mut self.runs_state, self.runs.len(), -1),
            KeyCode::Down => select(&mut self.runs_state, self.runs.len(), 1),
            KeyCode::Char('r') => self.load_runs(),
            KeyCode::Char('c') => {
                self.screen = Screen::RecordForm;
                self.field = 0;
                self.message.clear();
            }
            KeyCode::Char('w') => {
                let api = Api::new(&self.config.api_url, &self.config.api_key, "");
                self.load_workspaces(api);
            }
            KeyCode::Enter => {
                if let Some(run) = self
                    .runs_state
                    .selected()
                    .and_then(|i| self.runs.get(i))
                    .cloned()
                {
                    self.open_run(run);
                }
            }
            _ => {}
        }
    }

    fn key_run(&mut self, key: KeyEvent) {
        match key.code {
            KeyCode::Esc | KeyCode::Char('q') if !self.running => {
                self.screen = Screen::Runs;
                self.load_runs();
            }
            KeyCode::Up => select(&mut self.case_state, self.cases.len(), -1),
            KeyCode::Down => select(&mut self.case_state, self.cases.len(), 1),
            KeyCode::Char('h') if !self.running => self.headed = !self.headed,
            KeyCode::Char('r') => self.start_run(),
            _ => {}
        }
    }

    fn key_record_form(&mut self, key: KeyEvent) {
        match key.code {
            KeyCode::Esc => self.screen = Screen::Runs,
            KeyCode::Tab | KeyCode::Up | KeyCode::Down => self.field = 1 - self.field,
            KeyCode::Enter => {
                if self.field == 0 {
                    self.field = 1;
                } else {
                    self.find_case();
                }
            }
            _ => Self::type_into(
                if self.field == 0 {
                    &mut self.case_input
                } else {
                    &mut self.start_url
                },
                key,
            ),
        }
    }
}

fn dim() -> Style {
    Style::default().fg(Color::DarkGray)
}

fn field(label: &str, value: &str, focused: bool, secret: bool) -> Paragraph<'static> {
    let shown = if secret {
        "•".repeat(value.chars().count())
    } else {
        value.to_string()
    };
    let cursor = if focused { "▏" } else { "" };
    let style = if focused {
        Style::default().fg(Color::Cyan)
    } else {
        Style::default()
    };
    Paragraph::new(format!("{shown}{cursor}")).block(
        Block::default()
            .borders(Borders::ALL)
            .title(label.to_string())
            .border_style(style),
    )
}

fn mark_span(mark: &str) -> Span<'static> {
    match mark {
        "passed" => Span::styled("✔ passed", Style::default().fg(Color::Green)),
        "failed" => Span::styled("✘ failed", Style::default().fg(Color::Red)),
        "running" => Span::styled("… running", Style::default().fg(Color::Yellow)),
        "" => Span::styled("", dim()),
        other => Span::styled(other.to_string(), dim()),
    }
}

fn draw(frame: &mut Frame, app: &mut App) {
    let area = frame.area();
    let rows = Layout::default()
        .direction(Direction::Vertical)
        .constraints([
            Constraint::Length(1),
            Constraint::Min(3),
            Constraint::Length(2),
        ])
        .split(area);
    let title = match app.screen {
        Screen::Setup => "Sign in",
        Screen::Workspaces => "Choose a workspace",
        Screen::Runs => "Test runs",
        Screen::Run => "Run",
        Screen::RecordForm => "Record a test case",
        Screen::Recording => "Recording",
    };
    let busy = if app.busy { "  (loading…)" } else { "" };
    frame.render_widget(
        Paragraph::new(Line::from(vec![
            Span::styled(
                " Khun Phaen runner ",
                Style::default().add_modifier(Modifier::BOLD),
            ),
            Span::styled(format!("· {title}{busy}"), dim()),
        ])),
        rows[0],
    );
    let hint = match app.screen {
        Screen::Setup => "Tab switch field · Enter continue · Esc quit",
        Screen::Workspaces => "↑↓ choose · Enter select · Esc back",
        Screen::Runs => {
            "↑↓ choose · Enter open · c record a case · r refresh · w workspace · q quit"
        }
        Screen::Run if app.running => {
            "Running… results are sent to the server as each case finishes"
        }
        Screen::Run => "↑↓ browse · r run recorded cases · h show browser · Esc back",
        Screen::RecordForm => "Tab switch field · Enter start · Esc back",
        Screen::Recording => "Enter finish and save · Esc discard",
    };
    frame.render_widget(
        Paragraph::new(vec![
            Line::from(Span::styled(
                app.message.clone(),
                Style::default().fg(Color::Yellow),
            )),
            Line::from(Span::styled(hint, dim())),
        ]),
        rows[2],
    );
    let body = rows[1];
    match app.screen {
        Screen::Setup => {
            let parts = Layout::default()
                .direction(Direction::Vertical)
                .constraints([
                    Constraint::Length(2),
                    Constraint::Length(3),
                    Constraint::Length(3),
                    Constraint::Min(0),
                ])
                .split(body);
            frame.render_widget(
                Paragraph::new(
                    "In the app open Profile → API keys → Create runner key, then paste the key here.",
                )
                .style(dim()),
                parts[0],
            );
            frame.render_widget(
                field("Server", &app.url_input, app.field == 0, false),
                parts[1],
            );
            frame.render_widget(
                field("API key", &app.key_input, app.field == 1, true),
                parts[2],
            );
        }
        Screen::Workspaces => {
            let items: Vec<ListItem> = app
                .workspaces
                .iter()
                .map(|(_, n)| ListItem::new(n.clone()))
                .collect();
            frame.render_stateful_widget(list(items), body, &mut app.workspace_state);
        }
        Screen::Runs => {
            let items: Vec<ListItem> = app
                .runs
                .iter()
                .map(|r| {
                    ListItem::new(Line::from(vec![
                        Span::raw(format!("{:<44}", truncate(&r.name, 42))),
                        Span::styled(format!("{:<10}", r.status), dim()),
                        Span::styled(format!("{} cases", r.total), dim()),
                    ]))
                })
                .collect();
            frame.render_stateful_widget(list(items), body, &mut app.runs_state);
        }
        Screen::Run => {
            let parts = Layout::default()
                .direction(Direction::Vertical)
                .constraints([
                    Constraint::Min(4),
                    Constraint::Length(if app.log.is_empty() { 0 } else { 6 }),
                ])
                .split(body);
            let items: Vec<ListItem> = app
                .cases
                .iter()
                .enumerate()
                .map(|(i, c)| {
                    let mark = app.marks.get(i).cloned().unwrap_or_default();
                    let shown = if mark.is_empty() {
                        c.status.clone()
                    } else {
                        mark.clone()
                    };
                    ListItem::new(Line::from(vec![
                        Span::styled(format!("TC-{:<5}", c.test_no), dim()),
                        Span::raw(format!("{:<52}", truncate(&c.name, 50))),
                        if mark.is_empty() {
                            Span::styled(shown, dim())
                        } else {
                            mark_span(&shown)
                        },
                    ]))
                })
                .collect();
            let title = format!(
                "{} · browser {}",
                app.run.as_ref().map_or("", |r| r.name.as_str()),
                if app.headed { "visible" } else { "hidden" }
            );
            frame.render_stateful_widget(
                list(items).block(Block::default().borders(Borders::ALL).title(title)),
                parts[0],
                &mut app.case_state,
            );
            if !app.log.is_empty() {
                let lines: Vec<Line> = app
                    .log
                    .iter()
                    .rev()
                    .take(4)
                    .rev()
                    .map(|l| Line::from(l.clone()))
                    .collect();
                frame.render_widget(
                    Paragraph::new(lines)
                        .wrap(Wrap { trim: true })
                        .block(Block::default().borders(Borders::ALL).title("Log")),
                    parts[1],
                );
            }
        }
        Screen::RecordForm => {
            let parts = Layout::default()
                .direction(Direction::Vertical)
                .constraints([
                    Constraint::Length(2),
                    Constraint::Length(3),
                    Constraint::Length(3),
                    Constraint::Min(0),
                ])
                .split(body);
            frame.render_widget(
                Paragraph::new("A browser window opens. Do the test by hand; every click and field is recorded.").style(dim()),
                parts[0],
            );
            frame.render_widget(
                field(
                    "Test case (TC-12 or 12)",
                    &app.case_input,
                    app.field == 0,
                    false,
                ),
                parts[1],
            );
            frame.render_widget(
                field(
                    "Start page (https://…)",
                    &app.start_url,
                    app.field == 1,
                    false,
                ),
                parts[2],
            );
        }
        Screen::Recording => {
            let case = app
                .rec_case
                .as_ref()
                .map_or(String::new(), |c| format!("TC-{} {}", c.test_no, c.name));
            let status = if app.rec_ready {
                format!("● Recording {case}\n\n{} steps captured so far.\n\nDo the test in the browser window.\nAlt+click an element to add a check that its text is on the page.\nPasswords are never stored: they are replaced by {{{{secret:password}}}}.", app.rec_steps)
            } else {
                format!("Starting the browser for {case}…")
            };
            frame.render_widget(
                Paragraph::new(status).wrap(Wrap { trim: false }),
                centered(body),
            );
        }
    }
}

fn list(items: Vec<ListItem<'_>>) -> List<'_> {
    List::new(items)
        .block(Block::default().borders(Borders::ALL))
        .highlight_style(Style::default().add_modifier(Modifier::REVERSED))
        .highlight_symbol("▌")
}

fn centered(area: Rect) -> Rect {
    Rect {
        x: area.x + 2,
        y: area.y + 1,
        width: area.width.saturating_sub(4),
        height: area.height.saturating_sub(2),
    }
}

fn truncate(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        text.to_string()
    } else {
        format!(
            "{}…",
            text.chars().take(max.saturating_sub(1)).collect::<String>()
        )
    }
}

pub async fn run(config: Config) -> Result<()> {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let mut app = App::new(config, tx);
    if app.screen == Screen::Runs {
        app.load_runs();
    }
    let mut terminal: DefaultTerminal = ratatui::init();
    let result = event_loop(&mut terminal, &mut app, &mut rx).await;
    ratatui::restore();
    result
}

async fn event_loop(
    terminal: &mut DefaultTerminal,
    app: &mut App,
    rx: &mut mpsc::UnboundedReceiver<Msg>,
) -> Result<()> {
    while !app.quit {
        terminal.draw(|frame| draw(frame, app))?;
        while let Ok(msg) = rx.try_recv() {
            app.on_msg(msg);
        }
        if event::poll(Duration::from_millis(100))? {
            if let Event::Key(key) = event::read()? {
                if key.kind == KeyEventKind::Press {
                    app.on_key(key);
                }
            }
        }
    }
    Ok(())
}
