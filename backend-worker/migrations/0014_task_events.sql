-- Change feed for GET /api/workspaces/:id/events. Triggers write each event in the same transaction as the change,
-- so every write path (handlers, cascades, bulk import) is covered and nothing is lost. seq is the cursor.
CREATE TABLE task_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,
 task_id TEXT NOT NULL,
 task_number INTEGER,
 project TEXT,
 from_status TEXT,
 to_status TEXT,
 author TEXT,
 at TEXT NOT NULL
);
CREATE INDEX task_events_workspace ON task_events(workspace_id,seq);
CREATE TRIGGER task_events_task_insert AFTER INSERT ON documents WHEN new.kind='tasks' BEGIN
 INSERT INTO task_events(workspace_id,kind,task_id,task_number,project,to_status,at)
  VALUES(new.workspace_id,'task.created',new.id,json_extract(new.payload,'$.task_number'),json_extract(new.payload,'$.project'),json_extract(new.payload,'$.status'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
-- A write that changes nothing but updated_at is not an event.
CREATE TRIGGER task_events_task_update AFTER UPDATE OF payload ON documents
 WHEN new.kind='tasks' AND old.kind='tasks' AND json_remove(old.payload,'$.updated_at') IS NOT json_remove(new.payload,'$.updated_at') BEGIN
 INSERT INTO task_events(workspace_id,kind,task_id,task_number,project,from_status,to_status,at)
  VALUES(new.workspace_id,
   CASE WHEN json_extract(old.payload,'$.status') IS NOT json_extract(new.payload,'$.status') THEN 'task.moved' ELSE 'task.updated' END,
   new.id,json_extract(new.payload,'$.task_number'),json_extract(new.payload,'$.project'),
   json_extract(old.payload,'$.status'),json_extract(new.payload,'$.status'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER task_events_task_delete AFTER DELETE ON documents WHEN old.kind='tasks' BEGIN
 INSERT INTO task_events(workspace_id,kind,task_id,task_number,project,from_status,at)
  VALUES(old.workspace_id,'task.deleted',old.id,json_extract(old.payload,'$.task_number'),json_extract(old.payload,'$.project'),json_extract(old.payload,'$.status'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
CREATE TRIGGER task_events_comment_insert AFTER INSERT ON documents WHEN new.kind='comments' BEGIN
 INSERT INTO task_events(workspace_id,kind,task_id,task_number,project,author,at)
  SELECT new.workspace_id,'comment.added',new.parent_id,json_extract(t.payload,'$.task_number'),json_extract(t.payload,'$.project'),json_extract(new.payload,'$.created_by_name'),strftime('%Y-%m-%dT%H:%M:%fZ','now')
  FROM (SELECT 1) LEFT JOIN documents t ON t.id=new.parent_id;
END;
-- Keep the newest 1000 events of each workspace.
CREATE TRIGGER task_events_prune AFTER INSERT ON task_events BEGIN
 DELETE FROM task_events WHERE workspace_id=new.workspace_id AND seq<=(SELECT seq FROM task_events WHERE workspace_id=new.workspace_id ORDER BY seq DESC LIMIT 1 OFFSET 1000);
END;
