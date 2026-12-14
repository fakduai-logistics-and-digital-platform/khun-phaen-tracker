//! Anonymous retrospective boards, shared by every signed-in user rather than one workspace.
//!
//! Cards and votes never store who made them. Each participant is represented per retro by an HMAC
//! of the retro id and their user id, keyed by `CONFIG_ENCRYPTION_KEY`: enough to let people edit
//! their own cards and to enforce a vote limit, but the database alone does not say who wrote or
//! voted for what, and responses only ever say whether a card or vote is the caller's own.
use crate::{auth::User, db, discord_login, documents::Document, http, realtime, records};
use hmac::{Hmac, Mac};
use serde_json::{json, Map, Value};
use sha2::Sha256;
use worker::*;

const MAX_TITLE: usize = 120;
const MAX_COLUMN_TITLE: usize = 60;
const MAX_CARD: usize = 1000;
/// Merged cards hold the text of several cards, so they may grow past a single card's limit.
const MAX_MERGED_CARD: usize = 4000;
const MAX_COMMENT: usize = 500;
const MAX_COMMENTS: usize = 100;
const MAX_COLUMNS: usize = 8;
const MAX_VOTES_LIMIT: i64 = 50;
const COLORS: [&str; 6] = ["blue", "green", "red", "purple", "amber", "slate"];
const MAX_TIMER_MINUTES: i64 = 120;
const MINUTE_MS: i64 = 60_000;
/// Facilitator switches with their defaults. Keys outside this list are rejected.
const SETTINGS: [(&str, bool); 9] = [
    ("hide_cards", false),
    ("disable_voting", false),
    ("hide_vote_count", false),
    ("one_vote_per_card", true),
    ("allow_cards", true),
    ("allow_move", true),
    ("show_dates", false),
    ("allow_guests", true),
    ("allow_comments", true),
];

pub fn setting(retro: &Value, key: &str) -> bool {
    retro["settings"][key]
        .as_bool()
        .unwrap_or_else(|| SETTINGS.iter().any(|(k, default)| *k == key && *default))
}

/// Every facilitator switch with its current value, defaults filled in.
pub fn settings_view(retro: &Value) -> Value {
    Value::Object(SETTINGS.iter().map(|(k, _)| (k.to_string(), json!(setting(retro, k)))).collect())
}

/// Applies a partial settings object; only known switches with boolean values are accepted.
pub fn settings_patch(retro: &Value, input: &Value) -> std::result::Result<Value, &'static str> {
    let changes = input.as_object().ok_or("Settings must be an object")?;
    let mut out = settings_view(retro);
    for (key, value) in changes {
        if !SETTINGS.iter().any(|(k, _)| k == key) {
            return Err("Unknown setting");
        }
        out[key] = json!(value.as_bool().ok_or("Settings must be true or false")?);
    }
    Ok(out)
}

/// Shared countdown. Running: `ends_at_ms`; paused: `remaining_ms`; stopped: null.
pub fn timer_step(timer: &Value, input: &Value, now: i64) -> std::result::Result<Value, &'static str> {
    let minutes = |default: i64| input["minutes"].as_i64().unwrap_or(default);
    let running = timer["ends_at_ms"].as_i64();
    let paused = timer["remaining_ms"].as_i64();
    let duration = timer["duration_ms"].as_i64().unwrap_or(0);
    match http::text(input, "action") {
        "start" => {
            let m = minutes(5);
            if !(1..=MAX_TIMER_MINUTES).contains(&m) {
                return Err("Timer must be 1 to 120 minutes");
            }
            Ok(json!({"ends_at_ms":now + m * MINUTE_MS,"remaining_ms":null,"duration_ms":m * MINUTE_MS}))
        }
        "add" => {
            let add = minutes(1);
            if !(1..=30).contains(&add) {
                return Err("Add 1 to 30 minutes at a time");
            }
            let total = duration + add * MINUTE_MS;
            match (running, paused) {
                (Some(end), _) => Ok(json!({"ends_at_ms":end.max(now) + add * MINUTE_MS,"remaining_ms":null,"duration_ms":total})),
                (None, Some(left)) => Ok(json!({"ends_at_ms":null,"remaining_ms":left + add * MINUTE_MS,"duration_ms":total})),
                _ => Err("No timer is running"),
            }
        }
        "pause" => match running {
            Some(end) => Ok(json!({"ends_at_ms":null,"remaining_ms":(end - now).max(0),"duration_ms":duration})),
            None => Err("No timer is running"),
        },
        "resume" => match paused {
            Some(left) => Ok(json!({"ends_at_ms":now + left,"remaining_ms":null,"duration_ms":duration})),
            None => Err("The timer is not paused"),
        },
        "stop" => Ok(Value::Null),
        _ => Err("Unknown timer action"),
    }
}

fn now_ms() -> i64 {
    Date::now().as_millis() as i64
}

/// Per-retro participant key. Stable within one retro, unlinkable across retros without the secret.
pub fn participant(secret: &str, retro: &str, user: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC accepts any key length");
    mac.update(format!("retro-participant:v1\n{retro}\n{user}").as_bytes());
    mac.finalize().into_bytes()[..16].iter().map(|b| format!("{b:02x}")).collect()
}

fn me(env: &Env, retro: &str, user: &User) -> Result<String> {
    Ok(participant(&http::secret(env, "CONFIG_ENCRYPTION_KEY")?, retro, &user.id))
}

/// A guest's browser-held random id becomes their participant key; it can never equal a user's.
fn guest(env: &Env, retro: &str, id: &str) -> Result<String> {
    Ok(participant(&http::secret(env, "CONFIG_ENCRYPTION_KEY")?, retro, &format!("guest:{id}")))
}

/// Guest ids are random tokens made by the browser; reject anything that is not shaped like one.
pub fn valid_guest_id(id: &str) -> bool {
    (16..=64).contains(&id.len()) && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Compares share keys without leaking how many leading characters matched.
pub fn same_key(expected: &str, given: &str) -> bool {
    expected.len() == given.len()
        && !expected.is_empty()
        && expected.bytes().zip(given.bytes()).fold(0u8, |acc, (a, b)| acc | (a ^ b)) == 0
}

fn new_share_key() -> String {
    format!("{}{}", db::id(), db::id()).replace('-', "")
}

fn chars(text: &str) -> usize {
    text.chars().count()
}

/// Validated column list; keeps known ids so cards stay attached when columns are renamed.
pub fn columns(input: &Value) -> std::result::Result<Vec<Value>, &'static str> {
    let list = input.as_array().ok_or("Columns are required")?;
    if list.is_empty() || list.len() > MAX_COLUMNS {
        return Err("A retro needs between 1 and 8 columns");
    }
    let mut out = Vec::new();
    for column in list {
        let title = http::text(column, "title").trim();
        if title.is_empty() || chars(title) > MAX_COLUMN_TITLE {
            return Err("Column titles must be 1 to 60 characters");
        }
        let color = http::text(column, "color");
        let color = if COLORS.contains(&color) { color } else { "slate" };
        let id = http::text(column, "id");
        let id = if id.is_empty() { db::id() } else { id.to_owned() };
        out.push(json!({"id":id,"title":title,"color":color}));
    }
    Ok(out)
}

fn votes(card: &Value) -> &Map<String, Value> {
    static EMPTY: std::sync::OnceLock<Map<String, Value>> = std::sync::OnceLock::new();
    card["votes"].as_object().unwrap_or_else(|| EMPTY.get_or_init(Map::new))
}

/// D1 binds numbers as JS doubles, so a stored count can read back as `1.0`.
fn count(value: &Value) -> i64 {
    value.as_i64().or_else(|| value.as_f64().map(|f| f as i64)).unwrap_or(0)
}

fn vote_total(card: &Value) -> i64 {
    votes(card).values().map(count).sum()
}

fn votes_by(card: &Value, who: &str) -> i64 {
    votes(card).get(who).map(count).unwrap_or(0)
}

/// What a participant may see of a card: never its author or voters. Hidden cards show only to
/// their writer, and a hidden vote count leaves only the caller's own votes.
pub fn card_view(card: &Value, who: &str, retro: &Value) -> Value {
    let mine = http::text(card, "author") == who;
    let hidden = setting(retro, "hide_cards") && !mine;
    json!({
        "id": card["id"],
        "column_id": card["column_id"],
        "text": if hidden { Value::Null } else { card["text"].clone() },
        "hidden": hidden,
        "votes": if setting(retro, "hide_vote_count") { Value::Null } else { json!(vote_total(card)) },
        "my_votes": votes_by(card, who),
        "mine": mine,
        "merged": count(&card["merged"]),
        "comments": if hidden { json!([]) } else { comments_view(card, who) },
        "created_at": card["created_at"],
        "updated_at": card["updated_at"],
    })
}

/// Comments are anonymous like cards: each says only whether it is the caller's own.
fn comments_view(card: &Value, who: &str) -> Value {
    let list = card["comments"].as_array().into_iter().flatten();
    json!(list
        .map(|c| json!({"id":c["id"],"text":c["text"],"mine":http::text(c, "author") == who,"created_at":c["created_at"]}))
        .collect::<Vec<_>>())
}

/// Joins two cards: texts one after the other, each participant's votes added up (capped at one
/// per card when the retro allows only one), and comments kept in time order.
pub fn merge_cards(target: &Value, source: &Value, one_vote_per_card: bool) -> std::result::Result<Value, &'static str> {
    let text = format!("{}\n\n{}", http::text(target, "text"), http::text(source, "text"));
    if chars(&text) > MAX_MERGED_CARD {
        return Err("The merged card would be longer than 4000 characters");
    }
    let mut merged = target.clone();
    merged["text"] = json!(text);
    let mut all_votes = votes(target).clone();
    for (who, n) in votes(source) {
        let total = count(all_votes.get(who).unwrap_or(&json!(0))) + count(n);
        all_votes.insert(who.clone(), json!(if one_vote_per_card { total.min(1) } else { total }));
    }
    merged["votes"] = Value::Object(all_votes);
    let mut comments: Vec<Value> = [target, source]
        .iter()
        .flat_map(|c| c["comments"].as_array().cloned().unwrap_or_default())
        .collect();
    comments.sort_by(|a, b| http::text(a, "created_at").cmp(http::text(b, "created_at")));
    merged["comments"] = json!(comments);
    merged["merged"] = json!(count(&target["merged"]) + count(&source["merged"]) + 1);
    Ok(merged)
}

/// The host runs the board; system admins can step in for any retro.
fn can_manage(retro: &Value, user: &User) -> bool {
    http::text(retro, "host_id") == user.id || user.role == "admin"
}

fn is_open(retro: &Value) -> bool {
    http::text(retro, "status") != "closed"
}

fn parse(row: Option<Document>) -> Result<Option<Value>> {
    row.map(|r| serde_json::from_str(&r.payload).map_err(Error::from)).transpose()
}

async fn load_retro(db: &D1Database, id: &str) -> Result<Option<Value>> {
    parse(db::first(db, "SELECT payload FROM retros WHERE id=?", &[id.into()]).await?)
}

async fn load_card(db: &D1Database, retro: &str, id: &str) -> Result<Option<Value>> {
    parse(db::first(db, "SELECT payload FROM retro_cards WHERE id=? AND retro_id=?", &[id.into(), retro.into()]).await?)
}

async fn cards(db: &D1Database, retro: &str) -> Result<Vec<Value>> {
    let rows: Vec<Document> = db::all(db, "SELECT payload FROM retro_cards WHERE retro_id=? ORDER BY created_at,id", &[retro.into()]).await?;
    rows.into_iter().map(|r| serde_json::from_str(&r.payload).map_err(Error::from)).collect()
}

async fn save_retro(db: &D1Database, retro: &Value) -> Result<()> {
    db::run(db, "UPDATE retros SET payload=?,updated_at=? WHERE id=?", &[retro.to_string().into(), http::text(retro, "updated_at").into(), http::text(retro, "id").into()]).await
}

async fn save_card(db: &D1Database, card: &Value) -> Result<()> {
    db::run(db, "UPDATE retro_cards SET payload=?,updated_at=? WHERE id=?", &[card.to_string().into(), http::text(card, "updated_at").into(), http::text(card, "id").into()]).await
}

async fn board(db: &D1Database, retro: Value, who: &str, manage: bool, guest: bool) -> Result<Value> {
    let id = http::text(&retro, "id").to_owned();
    let who = who.to_owned();
    let all = cards(db, &id).await?;
    let used: i64 = all.iter().map(|c| votes_by(c, &who)).sum();
    let mut out = retro.clone();
    out["cards"] = json!(all.iter().map(|c| card_view(c, &who, &retro)).collect::<Vec<_>>());
    out["my_votes_used"] = json!(used);
    out["can_manage"] = json!(manage);
    if guest {
        // Guests already hold the link; they do not need internal ids or the key echoed back.
        if let Some(o) = out.as_object_mut() {
            o.remove("host_id");
            o.remove("share_key");
        }
    }
    out["settings"] = settings_view(&retro);
    out["server_now"] = json!(now_ms());
    Ok(out)
}

/// Realtime events carry only the retro id; clients refetch the anonymised board.
async fn notify(env: &Env, action: &str, retro: &str) {
    realtime::publish(env, realtime::RETRO_ROOM, "retro", action, retro, json!({"retro_id":retro})).await
}

/// `/api/retros[/:id[/cards[/:card[/vote]]]]`. Every signed-in user can see and join every retro.
pub async fn handle(req: &mut Request, env: &Env, user: &User, parts: &[&str]) -> Result<Response> {
    let db = env.d1("DB")?;
    let method = req.method();
    let Some(retro_id) = parts.get(2).copied() else {
        return match method {
            Method::Get => list(req, &db).await,
            Method::Post => create(req, env, &db, user).await,
            _ => http::error(405, "Method not allowed"),
        };
    };
    if retro_id == "hosts" && method == Method::Get {
        // People who can take over as host: every active user, by display name only.
        let users: Vec<User> = db::all(&db, "SELECT * FROM users WHERE is_active=1 ORDER BY created_at", &[]).await?;
        let list: Vec<Value> = users.iter().map(|u| json!({"id":u.id,"name":records::display_name(u)})).collect();
        return http::ok(json!({"data":list}));
    }
    if retro_id == "realtime-ticket" && method == Method::Post {
        return realtime::personal_ticket(env, user, &crate::auth::token(req).unwrap_or_default(), Some(realtime::RETRO_ROOM)).await;
    }
    let Some(retro) = load_retro(&db, retro_id).await? else {
        return http::error(404, "Retro not found");
    };

    match (parts.get(3).copied(), parts.get(4).copied(), parts.get(5).copied(), method) {
        (None, None, None, Method::Get) => {
            let who = me(env, retro_id, user)?;
            let manage = can_manage(&retro, user);
            http::ok(board(&db, retro, &who, manage, false).await?)
        }
        (None, None, None, Method::Patch | Method::Put) => update(req, env, &db, retro, user).await,
        (None, None, None, Method::Delete) => {
            if !can_manage(&retro, user) {
                return http::error(403, "Only the host can delete this retro");
            }
            db.batch(vec![
                db::statement(&db, "DELETE FROM retro_cards WHERE retro_id=?", &[retro_id.into()])?,
                db::statement(&db, "DELETE FROM retros WHERE id=?", &[retro_id.into()])?,
            ]).await?;
            notify(env, "delete", retro_id).await;
            http::ok(json!({"success":true}))
        }
        (Some("cards"), card, rest, method) => {
            let who = me(env, retro_id, user)?;
            let manage = can_manage(&retro, user);
            cards_route(req, env, &db, &retro, card, rest, parts.get(6).copied(), method, &who, manage).await
        }
        _ => http::error(404, "Not found"),
    }
}

/// Card writes shared by signed-in users and guests; `who` is the caller's participant key.
#[allow(clippy::too_many_arguments)]
async fn cards_route(
    req: &mut Request,
    env: &Env,
    db: &D1Database,
    retro: &Value,
    card: Option<&str>,
    rest: Option<&str>,
    sub: Option<&str>,
    method: Method,
    who: &str,
    manage: bool,
) -> Result<Response> {
    let retro_id = http::text(retro, "id");
    let Some(card) = card else {
        return match method {
            Method::Post => add_card(req, env, db, retro, who).await,
            _ => http::error(405, "Method not allowed"),
        };
    };
    if !is_open(retro) {
        return http::error(409, "This retro is closed");
    }
    let Some(existing) = load_card(db, retro_id, card).await? else {
        return http::error(404, "Card not found");
    };
    match (rest, sub, method) {
        (Some("vote"), None, Method::Post) => vote(req, env, db, retro, &existing, who).await,
        (Some("merge"), None, Method::Post) => merge(req, env, db, retro, existing, who, manage).await,
        (Some("comments"), None, Method::Post) => add_comment(req, env, db, retro, &existing, who).await,
        (Some("comments"), Some(comment), Method::Delete) => {
            delete_comment(env, db, retro, &existing, comment, who, manage).await
        }
        (None, None, Method::Patch | Method::Put) => edit_card(req, env, db, retro, existing, who, manage).await,
        (None, None, Method::Delete) => {
            if http::text(&existing, "author") != who && !manage {
                return http::error(403, "You can only delete your own cards");
            }
            db::run(db, "DELETE FROM retro_cards WHERE id=? AND retro_id=?", &[card.into(), retro_id.into()]).await?;
            notify(env, "update", retro_id).await;
            http::ok(json!({"success":true}))
        }
        _ => http::error(405, "Method not allowed"),
    }
}

/// `/api/public/retros/:id[/cards[/:card[/vote]]]?key=…` for people without an account.
/// The share key proves they were given the link; `X-Retro-Guest` is their browser's random id.
pub async fn public(req: &mut Request, env: &Env, parts: &[&str]) -> Result<Response> {
    let db = env.d1("DB")?;
    let Some(retro) = load_retro(&db, parts[3]).await? else {
        return http::error(404, "Retro not found");
    };
    let key = req.url()?.query_pairs().find(|(k, _)| k == "key").map(|(_, v)| v.into_owned()).unwrap_or_default();
    if !same_key(http::text(&retro, "share_key"), &key) || !setting(&retro, "allow_guests") {
        return http::error(403, "This link is not valid or guests are turned off");
    }
    let guest_id = req.headers().get("X-Retro-Guest")?.unwrap_or_default();
    if !valid_guest_id(&guest_id) {
        return http::error(400, "Missing guest id");
    }
    let who = guest(env, parts[3], &guest_id)?;
    let method = req.method();
    match (parts.get(4).copied(), parts.get(5).copied(), parts.get(6).copied()) {
        (None, None, None) if method == Method::Get => http::ok(board(&db, retro, &who, false, true).await?),
        (Some("cards"), card, rest) => {
            cards_route(req, env, &db, &retro, card, rest, parts.get(7).copied(), method, &who, false).await
        }
        _ => http::error(404, "Not found"),
    }
}

async fn verify_activity(req: &Request, env: &Env, db: &D1Database, input: &Value) -> Result<Option<Response>> {
    if discord_login::rate_limited(req, db).await? {
        return Ok(Some(http::error(429, "Too many attempts; try again later")?));
    }
    match discord_login::in_activity(env, http::text(input, "instance_id"), http::text(input, "code")).await {
        Ok(()) => Ok(None),
        Err((status, message)) => Ok(Some(http::error(status, message)?)),
    }
}

pub async fn join_activity(req: &mut Request, env: &Env) -> Result<Response> {
    let db = env.d1("DB")?;
    let input = http::body(req).await?;
    if let Some(error) = verify_activity(req, env, &db, &input).await? {
        return Ok(error);
    }
    let row: Option<Document> = db::first(&db,
        "SELECT payload FROM retros WHERE discord_instance=? ORDER BY created_at DESC,id DESC LIMIT 1",
        &[http::text(&input, "instance_id").into()]).await?;
    let Some(row) = row else {
        return http::error(404, "The host has not opened a retro in this Activity");
    };
    let retro: Value = serde_json::from_str(&row.payload)?;
    if !is_open(&retro) || !setting(&retro, "allow_guests") {
        return http::error(409, "The retro is not open to guests");
    }
    http::ok(json!({"id":retro["id"], "key":retro["share_key"]}))
}

async fn list(req: &Request, db: &D1Database) -> Result<Response> {
    let q = records::query(req)?;
    let (page, limit) = records::page(&q, 20, 100);
    let total: Option<Value> = db::first(db, "SELECT COUNT(*) total FROM retros", &[]).await?;
    let rows: Vec<Value> = db::all(db, "SELECT r.payload payload,(SELECT COUNT(*) FROM retro_cards c WHERE c.retro_id=r.id) card_count,(SELECT COALESCE(SUM(v.value),0) FROM retro_cards c,json_each(json_extract(c.payload,'$.votes')) v WHERE c.retro_id=r.id) vote_count FROM retros r ORDER BY r.created_at DESC,r.id DESC LIMIT ? OFFSET ?", &[limit.into(), ((page - 1) * limit).into()]).await?;
    let mut data = Vec::new();
    for row in rows {
        let mut retro: Value = serde_json::from_str(http::text(&row, "payload"))?;
        retro["card_count"] = json!(count(&row["card_count"]));
        retro["vote_count"] = json!(count(&row["vote_count"]));
        data.push(retro);
    }
    http::ok(json!({"data":data,"total":total.map(|v|v["total"].clone()).unwrap_or(json!(0)),"page":page,"limit":limit}))
}

fn max_votes(input: &Value) -> std::result::Result<i64, &'static str> {
    match input.get("max_votes") {
        None | Some(Value::Null) => Ok(0),
        Some(v) => v.as_i64().filter(|n| (0..=MAX_VOTES_LIMIT).contains(n)).ok_or("Max votes must be 0 to 50"),
    }
}

fn stamp(value: &mut Value, id: &str) {
    value["id"] = json!(id);
    value["created_at"] = json!(db::timestamp());
    value["updated_at"] = value["created_at"].clone();
}

async fn create(req: &mut Request, env: &Env, db: &D1Database, user: &User) -> Result<Response> {
    let input = http::body(req).await?;
    let title = http::text(&input, "title").trim();
    if title.is_empty() || chars(title) > MAX_TITLE {
        return http::error(400, "Title must be 1 to 120 characters");
    }
    let cols = match columns(&input["columns"]) {
        Ok(c) => c,
        Err(e) => return http::error(400, e),
    };
    let limit = match max_votes(&input) {
        Ok(n) => n,
        Err(e) => return http::error(400, e),
    };
    let instance = if let Some(activity) = input.get("discord_activity") {
        if let Some(error) = verify_activity(req, env, db, activity).await? {
            return Ok(error);
        }
        Some(http::text(activity, "instance_id"))
    } else {
        None
    };
    let id = db::id();
    let mut retro = json!({"title":title,"columns":cols,"max_votes":limit,"status":"open",
        "host_id":user.id,"host_name":records::display_name(user),"closed_at":null,"timer":null,
        "share_key":new_share_key()});
    retro["settings"] = settings_view(&retro);
    stamp(&mut retro, &id);
    db::run(db, "INSERT INTO retros(id,payload,created_at,updated_at,discord_instance) VALUES(?,?,?,?,?)", &[id.clone().into(), retro.to_string().into(), http::text(&retro, "created_at").into(), http::text(&retro, "updated_at").into(), instance.into()]).await?;
    notify(env, "create", &id).await;
    http::ok(retro)
}

async fn update(req: &mut Request, env: &Env, db: &D1Database, mut retro: Value, user: &User) -> Result<Response> {
    if !can_manage(&retro, user) {
        return http::error(403, "Only the host can change this retro");
    }
    let input = http::body(req).await?;
    let id = http::text(&retro, "id").to_owned();
    let mut patch = json!({});
    if let Some(title) = input.get("title").and_then(Value::as_str) {
        let title = title.trim();
        if title.is_empty() || chars(title) > MAX_TITLE {
            return http::error(400, "Title must be 1 to 120 characters");
        }
        patch["title"] = json!(title);
    }
    if input.get("max_votes").is_some() {
        match max_votes(&input) {
            Ok(n) => patch["max_votes"] = json!(n),
            Err(e) => return http::error(400, e),
        }
    }
    if let Some(status) = input.get("status").and_then(Value::as_str) {
        match status {
            "open" => {
                patch["status"] = json!("open");
                patch["closed_at"] = Value::Null;
            }
            "closed" => {
                patch["status"] = json!("closed");
                patch["closed_at"] = json!(db::timestamp());
                patch["timer"] = Value::Null;
            }
            _ => return http::error(400, "Status must be open or closed"),
        }
    }
    if input.get("columns").is_some() {
        let cols = match columns(&input["columns"]) {
            Ok(c) => c,
            Err(e) => return http::error(400, e),
        };
        let kept: Vec<&str> = cols.iter().map(|c| http::text(c, "id")).collect();
        if cards(db, &id).await?.iter().any(|c| !kept.contains(&http::text(c, "column_id"))) {
            return http::error(409, "Move or delete the cards in a column before removing it");
        }
        patch["columns"] = json!(cols);
    }
    if let Some(host) = input.get("host_id").and_then(Value::as_str) {
        let Some(target) = db::first::<User>(db, "SELECT * FROM users WHERE id=? AND is_active=1", &[host.into()]).await? else {
            return http::error(404, "User not found");
        };
        patch["host_id"] = json!(target.id);
        patch["host_name"] = json!(records::display_name(&target));
    }
    if input["rotate_key"].as_bool() == Some(true) {
        patch["share_key"] = json!(new_share_key());
    }
    if let Some(changes) = input.get("settings") {
        match settings_patch(&retro, changes) {
            Ok(next) => patch["settings"] = next,
            Err(e) => return http::error(400, e),
        }
    }
    if let Some(step) = input.get("timer") {
        match timer_step(&retro["timer"], step, now_ms()) {
            Ok(next) => patch["timer"] = next,
            Err(e) => return http::error(409, e),
        }
    }
    if patch.as_object().is_some_and(Map::is_empty) {
        return http::error(400, "Nothing to update");
    }
    records::merge(&mut retro, &patch);
    retro["updated_at"] = json!(db::timestamp());
    save_retro(db, &retro).await?;
    notify(env, "update", &id).await;
    http::ok(retro)
}

fn card_text(input: &Value, limit: usize) -> std::result::Result<String, &'static str> {
    let text = http::text(input, "text").trim();
    if text.is_empty() || chars(text) > limit {
        return Err("Cards must be 1 to 1000 characters (4000 for merged cards)");
    }
    Ok(text.to_owned())
}

fn has_column(retro: &Value, column: &str) -> bool {
    retro["columns"].as_array().into_iter().flatten().any(|c| http::text(c, "id") == column)
}

async fn add_card(req: &mut Request, env: &Env, db: &D1Database, retro: &Value, who: &str) -> Result<Response> {
    if !is_open(retro) {
        return http::error(409, "This retro is closed");
    }
    if !setting(retro, "allow_cards") {
        return http::error(409, "The host has paused adding cards");
    }
    let input = http::body(req).await?;
    let column = http::text(&input, "column_id");
    if !has_column(retro, column) {
        return http::error(400, "Unknown column");
    }
    let text = match card_text(&input, MAX_CARD) {
        Ok(t) => t,
        Err(e) => return http::error(400, e),
    };
    let retro_id = http::text(retro, "id");
    let id = db::id();
    let mut card = json!({"column_id":column,"text":text,"author":who,"votes":{}});
    stamp(&mut card, &id);
    db::run(db, "INSERT INTO retro_cards(id,retro_id,payload,created_at,updated_at) VALUES(?,?,?,?,?)", &[id.clone().into(), retro_id.into(), card.to_string().into(), http::text(&card, "created_at").into(), http::text(&card, "updated_at").into()]).await?;
    notify(env, "update", retro_id).await;
    http::ok(card_view(&card, who, retro))
}

/// Authors edit and move their own cards; the host may also move anyone's card, for example a
/// "To Improve" card into "Action Items", even while moving is turned off for everyone else.
async fn edit_card(
    req: &mut Request,
    env: &Env,
    db: &D1Database,
    retro: &Value,
    mut card: Value,
    who: &str,
    manage: bool,
) -> Result<Response> {
    let mine = http::text(&card, "author") == who;
    let input = http::body(req).await?;
    let mut changed = false;
    if input.get("text").is_some() {
        if !mine {
            return http::error(403, "You can only edit your own cards");
        }
        if !setting(retro, "allow_cards") {
            return http::error(409, "The host has paused editing cards");
        }
        let limit = if count(&card["merged"]) > 0 { MAX_MERGED_CARD } else { MAX_CARD };
        match card_text(&input, limit) {
            Ok(t) => card["text"] = json!(t),
            Err(e) => return http::error(400, e),
        }
        changed = true;
    }
    if let Some(column) = input.get("column_id").and_then(Value::as_str) {
        if !mine && !manage {
            return http::error(403, "You can only move your own cards");
        }
        if !manage && !setting(retro, "allow_move") {
            return http::error(409, "The host has turned off moving cards");
        }
        if !has_column(retro, column) {
            return http::error(400, "Unknown column");
        }
        card["column_id"] = json!(column);
        changed = true;
    }
    if !changed {
        return http::error(400, "Nothing to update");
    }
    card["updated_at"] = json!(db::timestamp());
    save_card(db, &card).await?;
    notify(env, "update", http::text(retro, "id")).await;
    http::ok(card_view(&card, who, retro))
}

/// `POST cards/:id/merge {"into": target}` folds this card into the target card and deletes it.
/// The host may merge any two cards; anyone else only two of their own.
async fn merge(req: &mut Request, env: &Env, db: &D1Database, retro: &Value, source: Value, who: &str, manage: bool) -> Result<Response> {
    if setting(retro, "hide_cards") {
        return http::error(409, "Show the cards before merging them");
    }
    let input = http::body(req).await?;
    let retro_id = http::text(retro, "id");
    let into = http::text(&input, "into");
    if into.is_empty() || into == http::text(&source, "id") {
        return http::error(400, "Pick another card to merge into");
    }
    let Some(target) = load_card(db, retro_id, into).await? else {
        return http::error(404, "Card not found");
    };
    let owns_both = http::text(&source, "author") == who && http::text(&target, "author") == who;
    if !manage && !owns_both {
        return http::error(403, "Only the host can merge other people's cards");
    }
    let mut merged = match merge_cards(&target, &source, setting(retro, "one_vote_per_card")) {
        Ok(m) => m,
        Err(e) => return http::error(400, e),
    };
    merged["updated_at"] = json!(db::timestamp());
    db.batch(vec![
        db::statement(db, "UPDATE retro_cards SET payload=?,updated_at=? WHERE id=? AND retro_id=?", &[merged.to_string().into(), http::text(&merged, "updated_at").into(), into.into(), retro_id.into()])?,
        db::statement(db, "DELETE FROM retro_cards WHERE id=? AND retro_id=?", &[http::text(&source, "id").into(), retro_id.into()])?,
    ])
    .await?;
    notify(env, "update", retro_id).await;
    http::ok(card_view(&merged, who, retro))
}

async fn add_comment(req: &mut Request, env: &Env, db: &D1Database, retro: &Value, card: &Value, who: &str) -> Result<Response> {
    if !setting(retro, "allow_comments") {
        return http::error(409, "The host has turned off comments");
    }
    if setting(retro, "hide_cards") && http::text(card, "author") != who {
        return http::error(409, "Comments open once the cards are shown");
    }
    if card["comments"].as_array().is_some_and(|c| c.len() >= MAX_COMMENTS) {
        return http::error(409, "This card has too many comments");
    }
    let input = http::body(req).await?;
    let text = http::text(&input, "text").trim();
    if text.is_empty() || chars(text) > MAX_COMMENT {
        return http::error(400, "Comments must be 1 to 500 characters");
    }
    let comment = json!({"id":db::id(),"text":text,"author":who,"created_at":db::timestamp()});
    let retro_id = http::text(retro, "id");
    // Appended in one statement so two people commenting at once do not overwrite each other.
    db::run(db, "UPDATE retro_cards SET payload=json_set(payload,'$.comments',json_insert(COALESCE(json_extract(payload,'$.comments'),json('[]')),'$[#]',json(?))),updated_at=? WHERE id=? AND retro_id=?", &[comment.to_string().into(), db::timestamp().into(), http::text(card, "id").into(), retro_id.into()]).await?;
    notify(env, "update", retro_id).await;
    let updated = load_card(db, retro_id, http::text(card, "id")).await?.unwrap_or_else(|| card.clone());
    http::ok(card_view(&updated, who, retro))
}

async fn delete_comment(env: &Env, db: &D1Database, retro: &Value, card: &Value, comment: &str, who: &str, manage: bool) -> Result<Response> {
    let found = card["comments"].as_array().into_iter().flatten().find(|c| http::text(c, "id") == comment);
    let Some(found) = found else {
        return http::error(404, "Comment not found");
    };
    if http::text(found, "author") != who && !manage {
        return http::error(403, "You can only delete your own comments");
    }
    let retro_id = http::text(retro, "id");
    db::run(db, "UPDATE retro_cards SET payload=json_set(payload,'$.comments',(SELECT json_group_array(json(value)) FROM json_each(retro_cards.payload,'$.comments') WHERE json_extract(value,'$.id')<>?)),updated_at=? WHERE id=? AND retro_id=?", &[comment.into(), db::timestamp().into(), http::text(card, "id").into(), retro_id.into()]).await?;
    notify(env, "update", retro_id).await;
    http::ok(json!({"success":true}))
}

/// Remaining votes check for adding one more vote; `limit` 0 means unlimited.
pub fn may_vote(limit: i64, used: i64) -> bool {
    limit == 0 || used < limit
}

async fn vote(req: &mut Request, env: &Env, db: &D1Database, retro: &Value, card: &Value, who: &str) -> Result<Response> {
    let input = http::body(req).await?;
    let delta = input["delta"].as_i64().unwrap_or(0);
    if delta != 1 && delta != -1 {
        return http::error(400, "Delta must be 1 or -1");
    }
    if setting(retro, "disable_voting") {
        return http::error(409, "Voting is turned off");
    }
    let retro_id = http::text(retro, "id");
    if delta == 1 && setting(retro, "one_vote_per_card") && votes_by(card, who) >= 1 {
        return http::error(409, "One vote per card");
    }
    if delta == 1 {
        let used: i64 = cards(db, retro_id).await?.iter().map(|c| votes_by(c, who)).sum();
        if !may_vote(count(&retro["max_votes"]), used) {
            return http::error(409, "You have used all your votes");
        }
    } else if votes_by(card, who) == 0 {
        return http::error(409, "You have not voted for this card");
    }
    // One statement so concurrent votes on the same card do not overwrite each other.
    let path = format!("$.votes.\"{who}\"");
    let id = http::text(card, "id");
    db::run(db, "UPDATE retro_cards SET payload=json_set(payload,?,CAST(MAX(0,COALESCE(json_extract(payload,?),0)+?) AS INTEGER)),updated_at=? WHERE id=? AND retro_id=?", &[path.clone().into(), path.into(), (delta as f64).into(), db::timestamp().into(), id.into(), retro_id.into()]).await?;
    notify(env, "update", retro_id).await;
    let updated = load_card(db, retro_id, id).await?.unwrap_or_else(|| card.clone());
    http::ok(card_view(&updated, who, retro))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn participant_is_stable_per_retro_and_unlinkable_across_retros() {
        let a = participant("secret", "retro-1", "user-1");
        assert_eq!(a, participant("secret", "retro-1", "user-1"));
        assert_ne!(a, participant("secret", "retro-2", "user-1"));
        assert_ne!(a, participant("secret", "retro-1", "user-2"));
        assert_ne!(a, participant("other", "retro-1", "user-1"));
        assert_eq!(a.len(), 32);
        assert!(!a.contains("user-1"));
    }

    #[test]
    fn card_view_hides_author_and_voters() {
        let me = participant("s", "r", "me");
        let other = participant("s", "r", "other");
        let card = json!({"id":"c","column_id":"k","text":"hi","author":other,
            "votes":{me.clone():2, other.clone():1},"created_at":"t","updated_at":"t"});
        let retro = json!({});
        let view = card_view(&card, &me, &retro);
        assert_eq!(view["votes"], 3);
        let floats = json!({"author":"x","votes":{me.clone():1.0}});
        assert_eq!(card_view(&floats, &me, &retro)["my_votes"], 1);
        assert_eq!(view["my_votes"], 2);
        assert_eq!(view["mine"], false);
        let text = view.to_string();
        assert!(!text.contains(&other) && !text.contains(&me), "no participant keys in output");
        assert!(view.get("author").is_none());
        assert_eq!(card_view(&card, &other, &retro)["mine"], true);
    }

    #[test]
    fn hidden_cards_and_vote_counts() {
        let me = participant("s", "r", "me");
        let other = participant("s", "r", "other");
        let retro = json!({"settings":{"hide_cards":true,"hide_vote_count":true}});
        let theirs = json!({"id":"a","text":"secret","author":other,"votes":{me.clone():1}});
        let view = card_view(&theirs, &me, &retro);
        assert!(view["text"].is_null() && view["hidden"] == true);
        assert!(view["votes"].is_null());
        assert_eq!(view["my_votes"], 1);
        let mine = json!({"id":"b","text":"mine","author":me,"votes":{}});
        assert_eq!(card_view(&mine, &me, &retro)["text"], "mine");
    }

    #[test]
    fn settings_defaults_and_patch() {
        let retro = json!({});
        assert!(setting(&retro, "allow_cards"));
        assert!(setting(&retro, "one_vote_per_card"));
        assert!(!setting(&retro, "hide_cards"));
        let next = settings_patch(&retro, &json!({"hide_cards":true})).unwrap();
        assert_eq!(next["hide_cards"], true);
        assert_eq!(next["allow_cards"], true);
        assert!(settings_patch(&retro, &json!({"card_author":true})).is_err());
        assert!(settings_patch(&retro, &json!({"hide_cards":"yes"})).is_err());
    }

    #[test]
    fn timer_lifecycle() {
        let t = timer_step(&Value::Null, &json!({"action":"start","minutes":5}), 1_000).unwrap();
        assert_eq!(t["ends_at_ms"], 1_000 + 300_000);
        let t = timer_step(&t, &json!({"action":"add"}), 2_000).unwrap();
        assert_eq!(t["ends_at_ms"], 1_000 + 360_000);
        assert_eq!(t["duration_ms"], 360_000);
        let paused = timer_step(&t, &json!({"action":"pause"}), 61_000).unwrap();
        assert_eq!(paused["remaining_ms"], 300_000);
        assert!(paused["ends_at_ms"].is_null());
        let resumed = timer_step(&paused, &json!({"action":"resume"}), 100_000).unwrap();
        assert_eq!(resumed["ends_at_ms"], 400_000);
        assert!(timer_step(&resumed, &json!({"action":"stop"}), 0).unwrap().is_null());
        assert!(timer_step(&Value::Null, &json!({"action":"pause"}), 0).is_err());
        assert!(timer_step(&Value::Null, &json!({"action":"start","minutes":0}), 0).is_err());
        assert!(timer_step(&Value::Null, &json!({"action":"start","minutes":121}), 0).is_err());
    }

    #[test]
    fn columns_are_validated_and_keep_ids() {
        let cols = columns(&json!([{"id":"keep","title":" Went well ","color":"green"},{"title":"Improve","color":"#fff"}])).unwrap();
        assert_eq!(cols[0]["id"], "keep");
        assert_eq!(cols[0]["title"], "Went well");
        assert_eq!(cols[1]["color"], "slate");
        assert!(!http::text(&cols[1], "id").is_empty());
        assert!(columns(&json!([])).is_err());
        assert!(columns(&json!([{"title":""}])).is_err());
        assert!(columns(&json!((0..9).map(|i| json!({"title":format!("c{i}")})).collect::<Vec<_>>())).is_err());
    }

    #[test]
    fn guest_ids_and_share_keys() {
        assert!(valid_guest_id("0f8fad5b-d9cb-469f-a165-70867728950e"));
        assert!(!valid_guest_id("short"));
        assert!(!valid_guest_id("has spaces in it 1234567"));
        assert!(!valid_guest_id(&"a".repeat(65)));
        assert!(same_key("abc123", "abc123"));
        assert!(!same_key("abc123", "abc124"));
        assert!(!same_key("abc123", "abc12"));
        assert!(!same_key("", ""));
        assert_ne!(participant("s", "r", "guest:x"), participant("s", "r", "x"));
    }

    #[test]
    fn merging_joins_text_votes_and_comments() {
        let target = json!({"id":"t","text":"Slow CI","author":"a","votes":{"a":1,"b":1},
            "comments":[{"id":"1","text":"yes","author":"b","created_at":"2"}]});
        let source = json!({"id":"s","text":"Flaky tests","author":"b","votes":{"b":1,"c":2},
            "comments":[{"id":"2","text":"same","author":"c","created_at":"1"}],"merged":1});
        let merged = merge_cards(&target, &source, true).unwrap();
        assert_eq!(merged["text"], "Slow CI\n\nFlaky tests");
        assert_eq!(merged["votes"], json!({"a":1,"b":1,"c":1}), "one vote per card stays one");
        assert_eq!(merged["author"], "a");
        assert_eq!(merged["id"], "t");
        assert_eq!(merged["merged"], 2);
        let ids: Vec<&str> = merged["comments"].as_array().unwrap().iter().map(|c| http::text(c, "id")).collect();
        assert_eq!(ids, ["2", "1"], "comments in time order");
        assert_eq!(merge_cards(&target, &source, false).unwrap()["votes"]["c"], 2);
        let long = json!({"text":"x".repeat(MAX_MERGED_CARD)});
        assert!(merge_cards(&long, &source, true).is_err());
    }

    #[test]
    fn comments_are_anonymous_and_hidden_with_the_card() {
        let me = participant("s", "r", "me");
        let other = participant("s", "r", "other");
        let card = json!({"id":"c","text":"t","author":other,"votes":{},
            "comments":[{"id":"1","text":"mine","author":me,"created_at":"t"},{"id":"2","text":"theirs","author":other,"created_at":"t"}]});
        let view = card_view(&card, &me, &json!({}));
        assert_eq!(view["comments"][0]["mine"], true);
        assert_eq!(view["comments"][1]["mine"], false);
        assert!(!view.to_string().contains(&other), "no participant keys in comments");
        let hidden = card_view(&card, &me, &json!({"settings":{"hide_cards":true}}));
        assert_eq!(hidden["comments"], json!([]));
    }

    #[test]
    fn vote_limit() {
        assert!(may_vote(0, 100));
        assert!(may_vote(3, 2));
        assert!(!may_vote(3, 3));
    }

    #[test]
    fn max_votes_range() {
        assert_eq!(max_votes(&json!({})), Ok(0));
        assert_eq!(max_votes(&json!({"max_votes":5})), Ok(5));
        assert!(max_votes(&json!({"max_votes":51})).is_err());
        assert!(max_votes(&json!({"max_votes":-1})).is_err());
    }
}
