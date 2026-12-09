# kp-runner

Record a test case once in a browser, then replay it on your own computer. No code needed.
It works on macOS and Windows and uses the Google Chrome or Microsoft Edge that is already installed.

## Install

Download the zip for your system from the `runner-v*` release and unzip it.

- macOS: use `kp-runner-macos-arm64` on Apple Silicon (M1 and later) and `kp-runner-macos-x64` on Intel.
  The binary is not signed, so macOS blocks it the first time. In Terminal run
  `xattr -d com.apple.quarantine ./kp-runner` once in the folder you unzipped it to.
- Windows: use `kp-runner-windows-x64` and run `kp-runner.exe` from PowerShell or Windows Terminal.
  If SmartScreen warns about it, choose More info → Run anyway.

Or build it yourself:

```sh
cd runner
cargo build --release   # binary: target/release/kp-runner
```

## First start

```sh
kp-runner
```

1. Paste a runner key: in the app open Profile → API keys → Create runner key.
   A runner key can only read test runs and cases, save recordings and report results.
   It cannot touch tasks, files, members or settings, and cannot connect to MCP.
2. Pick your workspace.

The key and workspace are saved in your user config folder (`khun-phaen-runner/config.json`).
You can also set `KP_API_URL`, `KP_API_KEY` and `KP_WORKSPACE` instead.

## Record a case

In the app, press `c`, type the case number (for example `TC-12`) and the first page to open.
A browser window opens. Do the test by hand and press Enter in the terminal when you are done.

- Alt+click an element to add a check that its text is on the page.
- Passwords are never stored. They become `{{secret:password}}`. Set the real value in `config.json`
  under `"secrets": { "password": "..." }`, or with the `KP_SECRET_PASSWORD` environment variable.

Without the TUI: `kp-runner record --case TC-12 --url https://example.com`

## Run a test run

Open a run, press `r`. Every case that has a recording runs in a fresh browser tab and its result is sent to the run.
A failed case gets the step that broke as its note, and a screenshot is saved in the temp folder (`kp-runner/`).
Cases without a recording are skipped. Press `h` first to watch the browser.

Without the TUI: `kp-runner run --run <run id> [--headed]` (exit code 1 when any case fails, so CI can use it).

## Stored format

The recording is a list of steps saved on the test case as `automation`:
`goto`, `click`, `fill`, `select`, `press`, `expect_text`, `expect_url`, `wait`.
The server accepts at most 300 steps and 2000 characters per field.

## Develop

```sh
cargo test                       # unit tests
cargo test -- --ignored          # records and replays a real page (needs Chrome or Edge)
```
