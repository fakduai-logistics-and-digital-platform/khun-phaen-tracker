use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// One automation step: a recorded browser step or an API step. The same JSON is stored on the test case (`automation`).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    Goto {
        url: String,
    },
    Click {
        selector: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },
    Fill {
        selector: String,
        value: String,
    },
    Select {
        selector: String,
        value: String,
    },
    Press {
        key: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        selector: Option<String>,
    },
    ExpectText {
        text: String,
    },
    ExpectUrl {
        contains: String,
    },
    Wait {
        ms: u64,
    },
    Request {
        method: String,
        url: String,
        #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
        headers: BTreeMap<String, String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        body: Option<String>,
    },
    ExpectStatus {
        status: u16,
    },
    ExpectJson {
        path: String,
        #[serde(default)]
        op: JsonOp,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        value: Option<String>,
    },
    Save {
        name: String,
        path: String,
    },
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "snake_case")]
pub enum JsonOp {
    #[default]
    Equals,
    Contains,
    Exists,
}

impl Action {
    pub fn describe(&self) -> String {
        match self {
            Action::Goto { url } => format!("Open {url}"),
            Action::Click { selector, text } => match text.as_deref().filter(|t| !t.is_empty()) {
                Some(t) => format!("Click \"{t}\""),
                None => format!("Click {selector}"),
            },
            Action::Fill { selector, value } => {
                let shown = if value.starts_with("{{secret:") {
                    value.as_str()
                } else {
                    value
                };
                format!("Type \"{shown}\" into {selector}")
            }
            Action::Select { selector, value } => format!("Choose \"{value}\" in {selector}"),
            Action::Press { key, .. } => format!("Press {key}"),
            Action::ExpectText { text } => format!("Expect text \"{text}\""),
            Action::ExpectUrl { contains } => format!("Expect URL to contain {contains}"),
            Action::Wait { ms } => format!("Wait {ms} ms"),
            Action::Request { method, url, .. } => format!("{} {url}", method.to_uppercase()),
            Action::ExpectStatus { status } => format!("Expect status {status}"),
            Action::ExpectJson { path, op, value } => {
                let value = value.as_deref().unwrap_or("");
                match op {
                    JsonOp::Equals => format!("Expect {path} to be \"{value}\""),
                    JsonOp::Contains => format!("Expect {path} to contain \"{value}\""),
                    JsonOp::Exists => format!("Expect {path} to exist"),
                }
            }
            Action::Save { name, path } => format!("Save {path} as {name}"),
        }
    }

    /// API steps run without a browser; a case made only of them never starts Chrome.
    pub fn needs_browser(&self) -> bool {
        !matches!(
            self,
            Action::Request { .. }
                | Action::ExpectStatus { .. }
                | Action::ExpectJson { .. }
                | Action::Save { .. }
                | Action::Wait { .. }
        )
    }
}

/// Folds a new recorded action into the list: repeated typing in one field keeps only the last value.
pub fn push_merged(list: &mut Vec<Action>, next: Action) {
    if let (Some(Action::Fill { selector: last, .. }), Action::Fill { selector, .. }) =
        (list.last(), &next)
    {
        if last == selector {
            list.pop();
        }
    }
    list.push(next);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typing_in_one_field_keeps_the_last_value() {
        let mut list = vec![Action::Goto {
            url: "https://x.test".into(),
        }];
        push_merged(
            &mut list,
            Action::Fill {
                selector: "#a".into(),
                value: "h".into(),
            },
        );
        push_merged(
            &mut list,
            Action::Fill {
                selector: "#a".into(),
                value: "hi".into(),
            },
        );
        push_merged(
            &mut list,
            Action::Fill {
                selector: "#b".into(),
                value: "x".into(),
            },
        );
        assert_eq!(list.len(), 3);
        assert_eq!(
            list[1],
            Action::Fill {
                selector: "#a".into(),
                value: "hi".into()
            }
        );
    }

    #[test]
    fn round_trips_the_stored_json_shape() {
        let json = r##"[{"type":"click","selector":"#go","text":"Go"},{"type":"expect_text","text":"Done"}]"##;
        let parsed: Vec<Action> = serde_json::from_str(json).unwrap();
        assert_eq!(parsed.len(), 2);
        assert_eq!(serde_json::to_string(&parsed).unwrap(), json);
    }

    #[test]
    fn reads_api_steps_with_defaults() {
        let json = r#"[{"type":"request","method":"GET","url":"https://x.test"},{"type":"expect_json","path":"a"},{"type":"expect_status","status":201}]"#;
        let parsed: Vec<Action> = serde_json::from_str(json).unwrap();
        assert_eq!(
            parsed[1],
            Action::ExpectJson {
                path: "a".into(),
                op: JsonOp::Equals,
                value: None
            }
        );
        assert!(parsed.iter().all(|a| !a.needs_browser()));
        assert!(Action::Goto { url: "x".into() }.needs_browser());
    }
}
