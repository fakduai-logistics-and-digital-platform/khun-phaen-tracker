mod actions;
mod api;
mod browser;
mod config;
mod http_steps;
mod runner;
mod tui;

use anyhow::{bail, Result};
use clap::{Parser, Subcommand};

#[derive(Parser)]
#[command(
    name = "kp-runner",
    version,
    about = "Record and replay browser and API tests for Khun Phaen Tracker"
)]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Record a test case in the browser (no code needed)
    Record {
        /// Test case number such as TC-12, or its id
        #[arg(long)]
        case: String,
        /// Page to start from
        #[arg(long)]
        url: String,
    },
    /// Run the recorded cases of a test run and report the results
    Run {
        /// Test run id
        #[arg(long)]
        run: String,
        /// Show the browser while it runs
        #[arg(long)]
        headed: bool,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();
    let config = config::Config::load();
    match cli.command {
        None => tui::run(config).await,
        Some(command) => {
            if !config.ready() {
                bail!("not set up yet: run `kp-runner` once to sign in, or set KP_API_KEY and KP_WORKSPACE");
            }
            let api = api::Api::new(&config.api_url, &config.api_key, &config.workspace_id);
            match command {
                Command::Record { case, url } => runner::record_cli(&api, &case, &url).await,
                Command::Run { run, headed } => runner::run_cli(&api, &config, &run, headed).await,
            }
        }
    }
}
