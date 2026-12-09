use serde::{Deserialize, Serialize};

/// One recorded browser step. The same JSON is stored on the test case (`automation`).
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
        }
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
}
