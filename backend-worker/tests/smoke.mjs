import assert from 'node:assert/strict';
import { parseEnv } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
const base=process.env.WORKER_TEST_URL;
if (!base || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw new Error('Use npm run worker:smoke with an isolated localhost Worker');
const env=await readFile(new URL('../.dev.vars',import.meta.url),'utf8');
const setup=parseEnv(env).INITIAL_SETUP_TOKEN;
const password=`Test-${crypto.randomUUID()}`;
const suffix=crypto.randomUUID();
async function request(path,method='GET',data,token,extra={}) {
  const response=await fetch(`${base}${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`} :{}),...extra},body:data===undefined?undefined:JSON.stringify(data)});
  const body=await response.json();
  return {status:response.status,body};
}
assert.equal((await request('/health')).status,200);
// Uses an isolated local D1 state directory. Never point this test at production.
let r=await request('/api/auth/invite','POST',{email:`admin-${suffix}@example.test`,password},undefined,{'X-Setup-Token':setup});
assert.equal(r.status,200,`bootstrap: ${JSON.stringify(r.body)}`);
r=await request('/api/auth/login','POST',{email:`admin-${suffix}@example.test`,password});
assert.equal(r.status,200,`login: ${JSON.stringify(r.body)}`);let admin=r.body.token;
assert.equal((await request('/api/auth/me','GET',undefined,admin)).body.role,'admin');
// Workzy: enabled by WORKZY_API_URL, but nobody is linked yet (no network call is made)
assert.deepEqual((await request('/api/integrations/workzy','GET',undefined,admin)).body,{enabled:true,connected:false,employee_code:null});
assert.deepEqual((await request('/api/integrations/workzy/today','GET',undefined,admin)).body,{connected:false});
assert.equal((await request('/api/integrations/workzy','POST',{code:'',password:''},admin)).status,400);
r=await request('/api/workspaces','POST',{name:'Worker smoke'},admin);assert.equal(r.status,200,JSON.stringify(r.body));
const workspace=r.body.workspace;
assert.match(workspace.id,/^[\da-f]{8}-[\da-f]{4}-4/);
await request('/api/auth/invite','POST',{email:`outsider-${suffix}@example.test`,password},admin);
r=await request('/api/auth/login','POST',{email:`outsider-${suffix}@example.test`,password});const outsider=r.body.token;const outsiderId=r.body.id;
assert.ok(outsider);
assert.equal((await request(`/api/workspaces/${workspace.id}/tasks`,'GET',undefined,outsider)).status,403);
assert.equal((await request(`/api/workspaces/${workspace.room_code}/realtime-ticket`,'POST',{},outsider)).status,403);
r=await request(`/api/workspaces/${workspace.id}/assignees`,'POST',{name:'Linked user',user_id:outsiderId},admin);
assert.equal(r.status,200,JSON.stringify(r.body));const member=r.body.assignee;
assert.equal((await request(`/api/workspaces/${workspace.id}/tasks`,'GET',undefined,outsider)).status,200);
assert.equal((await request(`/api/workspaces/${workspace.id}/assignees`,'POST',{name:'Cannot grant',user_id:outsiderId},outsider)).status,403);
// Co-manager: only the owner/admin grants it; it unlocks management but not deletion or appointing others.
const ws=`/api/workspaces/${workspace.id}`;
// Runner keys: kp-runner may read runs and cases, save recordings and report results, and nothing else.
{
  assert.equal((await request('/api/auth/api-keys','POST',{name:'bad scope',scope:'root'},admin)).status,400);
  r=await request('/api/auth/api-keys','POST',{name:'kp-runner',scope:'runner'},admin);
  assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.item.scope,'runner');
  const runnerKey=r.body.key;
  assert.equal((await request('/api/auth/api-keys','GET',undefined,admin)).body.keys.find(k=>k.id===r.body.item.id).scope,'runner');
  r=await request(`${ws}/test-cases`,'POST',{name:'Runner login',status:'actual'},admin);
  assert.equal(r.status,201,JSON.stringify(r.body));const caseId=r.body.id??r.body._id;
  r=await request(`${ws}/test-runs`,'POST',{name:'Runner run',test_case_ids:[caseId]},admin);
  assert.equal(r.status,201,JSON.stringify(r.body));const runId=r.body.id??r.body._id;
  assert.equal((await request('/api/workspaces','GET',undefined,runnerKey)).status,200);
  assert.equal((await request(`${ws}/test-runs`,'GET',undefined,runnerKey)).status,200);
  assert.equal((await request(`${ws}/test-runs/${runId}`,'GET',undefined,runnerKey)).status,200);
  assert.equal((await request(`${ws}/test-cases`,'GET',undefined,runnerKey)).status,200);
  assert.equal((await request(`/api/test-cases/${caseId}`,'GET',undefined,runnerKey)).status,200);
  const steps=[{type:'goto',url:'https://example.test'},{type:'expect_text',text:'Hi'},{type:'request',method:'POST',url:'https://api.example.test/login',headers:{'Content-Type':'application/json'},body:'{"password":"{{secret:password}}"}'},{type:'expect_status',status:200},{type:'save',name:'token',path:'data.token'},{type:'expect_json',path:'data.user',op:'exists'}];
  r=await request(`/api/test-cases/${caseId}/automation`,'PATCH',{automation:steps},runnerKey);
  assert.equal(r.status,200,JSON.stringify(r.body));
  assert.deepEqual((await request(`/api/test-cases/${caseId}`,'GET',undefined,runnerKey)).body.automation,steps);
  assert.equal((await request(`/api/test-cases/${caseId}/automation`,'PATCH',{automation:[{type:'eval',js:'x'}]},runnerKey)).status,400);
  r=await request(`${ws}/test-runs/${runId}/cases/${caseId}/status`,'PATCH',{status:'failed',note:'Step 2'},runnerKey);
  assert.equal(r.status,200,JSON.stringify(r.body));
  for (const [path,method,data] of [[`${ws}/tasks`,'GET'],[`${ws}/tasks`,'POST',{title:'x'}],[`/api/test-cases/${caseId}`,'PATCH',{name:'x'}],[`/api/test-cases/${caseId}`,'DELETE'],[`${ws}/test-runs/${runId}`,'DELETE'],['/api/auth/users','GET'],['/api/auth/api-keys','GET']]) {
    assert.equal((await request(path,method,data,runnerKey)).status,403,`${method} ${path}`);
  }
  assert.equal((await request('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list'},runnerKey)).status,403);
  assert.ok((await fetch(`${base}${ws}/test-runs/${runId}`,{method:'DELETE',headers:{Authorization:`Bearer ${admin}`}})).ok);
}
// Change feed and next task: events are written with the change; next picks the caller's or an unassigned todo by priority.
{
  r=await request('/api/workspaces','POST',{name:'Feed smoke'},admin);assert.equal(r.status,200);const feed=r.body.workspace;const ws=`/api/workspaces/${feed.id}`;
  r=await request(`${ws}/assignees`,'POST',{name:'Someone else'},admin);const other=r.body.assignee;
  r=await request(`${ws}/events`,'GET',undefined,admin);assert.equal(r.status,200,JSON.stringify(r.body));
  const start=r.body.last;assert.deepEqual(r.body.events,[]);
  assert.equal((await request(`${ws}/events?since=0`,'GET',undefined,'nope')).status,401);
  const make=async(title,priority,extra={})=>{const x=await request(`${ws}/tasks`,'POST',{title,priority,status:'todo',date:'2026-01-01',project:'feed',...extra},admin);assert.equal(x.status,200,JSON.stringify(x.body));return x.body.task;};
  const low=await make('Low one','low');const high=await make('High one','high');await make('Taken by member','urgent',{assignee_ids:[other.id]});
  r=await request(`${ws}/tasks/next`,'GET',undefined,admin);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.task.id,high.id);
  r=await request(`${ws}/tasks/next?project=none`,'GET',undefined,admin);assert.equal(r.body.task,null);
  assert.equal((await request(`${ws}/tasks/${high.id}`,'PATCH',{status:'in-progress'},admin)).status,200);
  assert.equal((await request(`${ws}/tasks/next`,'GET',undefined,admin)).body.task.id,low.id);
  r=await request(`${ws}/events?since=${start}`,'GET',undefined,admin);
  assert.deepEqual(r.body.events.map(e=>e.kind),['task.created','task.created','task.created','task.moved']);
  const moved=r.body.events[3];assert.equal(moved.task_id,high.id);assert.equal(moved.from,'todo');assert.equal(moved.to,'in-progress');
  const last=r.body.last;
  r=await request(`${ws}/events?since=${last}`,'GET',undefined,admin);assert.deepEqual(r.body.events,[]);
  const waiting=request(`${ws}/events?since=${last}&wait=10`,'GET',undefined,admin);
  await new Promise(done=>setTimeout(done,500));
  assert.equal((await request(`${ws}/tasks/${low.id}`,'DELETE',undefined,admin)).status,200);
  r=await waiting;assert.deepEqual(r.body.events.map(e=>e.kind),['task.deleted']);
  assert.equal((await request(`${ws}/events?since=99999999`,'GET',undefined,admin)).body.reset,true);
  r=await request('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'next_task',arguments:{workspace_id:feed.id}}},admin);
  assert.equal(r.status,200);assert.equal(JSON.parse(r.body.result.content[0].text).task,null,'the admin has no open todo left');
}
assert.equal((await request(`/api/workspaces/access/${workspace.id}`,'GET',undefined,outsider)).body.workspace.is_manager,false);
assert.equal((await request(ws,'PUT',{name:'Worker smoke'},outsider)).status,403);
assert.equal((await request(`/api/auth/users?workspace_id=${workspace.id}`,'GET',undefined,outsider)).status,403);
assert.equal((await request(`${ws}/assignees/${member.id}`,'PATCH',{workspace_role:'manager'},outsider)).status,403);
assert.equal((await request(`${ws}/assignees/${member.id}`,'PATCH',{workspace_role:'owner'},admin)).status,403);
r=await request(`${ws}/assignees/${member.id}`,'PATCH',{workspace_role:'manager'},admin);assert.equal(r.status,200,JSON.stringify(r.body));
assert.equal((await request(`/api/workspaces/access/${workspace.id}`,'GET',undefined,outsider)).body.workspace.is_manager,true);
assert.equal((await request(ws,'PUT',{name:'Worker smoke'},outsider)).status,200);
assert.equal((await request(`/api/auth/users?workspace_id=${workspace.id}`,'GET',undefined,outsider)).status,200);
assert.equal((await request(`${ws}/assignees/${member.id}`,'PATCH',{workspace_role:null},outsider)).status,403);
assert.equal((await request(`${ws}/assignees/${member.id}`,'DELETE',undefined,outsider)).status,403);
assert.equal((await request(ws,'DELETE',undefined,outsider)).status,403);
r=await request(`${ws}/assignees/${member.id}`,'PATCH',{workspace_role:null},admin);assert.equal(r.status,200,JSON.stringify(r.body));
assert.equal((await request(ws,'PUT',{name:'Worker smoke'},outsider)).status,403);
// Retro: shared by every signed-in user; anyone hosts; cards and votes never reveal who wrote or voted.
const adminId=(await request('/api/auth/me','GET',undefined,admin)).body.id;
r=await request('/api/retros','POST',{title:'Sprint 1',max_votes:2,columns:[{title:'Went Well',color:'green'},{title:'To Improve',color:'red'}]},outsider);
assert.equal(r.status,200,JSON.stringify(r.body));const retro=r.body;assert.equal(retro.host_id,outsiderId);
const [wentWell,toImprove]=retro.columns.map(c=>c.id);const rt=`/api/retros/${retro.id}`;
r=await request(`${rt}/cards`,'POST',{column_id:wentWell,text:'Admin card'},admin);assert.equal(r.status,200,JSON.stringify(r.body));const adminCard=r.body;
assert.equal(adminCard.mine,true);assert.equal(adminCard.author,undefined);
r=await request(`${rt}/cards`,'POST',{column_id:toImprove,text:'Member card'},outsider);assert.equal(r.status,200);const memberCard=r.body;
assert.equal((await request(`${rt}/cards`,'POST',{column_id:'nope',text:'x'},outsider)).status,400);
assert.equal((await request(`${rt}/cards/${adminCard.id}`,'PATCH',{text:'Hijack'},outsider)).status,403);
r=await request(`${rt}/cards/${adminCard.id}/vote`,'POST',{delta:1},outsider);assert.equal(r.status,200);assert.equal(r.body.votes,1);assert.equal(r.body.my_votes,1);
assert.equal((await request(`${rt}/cards/${adminCard.id}/vote`,'POST',{delta:1},outsider)).status,409,'one vote per card');
r=await request(rt,'GET',undefined,admin);assert.equal(r.status,200);
const leak=JSON.stringify(r.body.cards);
for(const id of [adminId,outsiderId])assert.ok(id&&!leak.includes(id),'card list must not contain user ids');
assert.ok(r.body.cards.every(c=>!('author' in c)&&typeof c.votes==='number'),'no author, only vote totals');
assert.equal(r.body.cards.find(c=>c.id===adminCard.id).my_votes,0,'the admin did not vote; the vote stays anonymous');
assert.equal(r.body.can_manage,true,'a system admin can manage any retro');
r=await request(rt,'PATCH',{settings:{hide_cards:true,hide_vote_count:true}},outsider);assert.equal(r.status,200,JSON.stringify(r.body));
r=await request(rt,'GET',undefined,admin);
assert.equal(r.body.cards.find(c=>c.id===memberCard.id).text,null,'hidden cards show only to their writer');
assert.equal(r.body.cards.find(c=>c.id===adminCard.id).text,'Admin card');
assert.equal(r.body.cards.find(c=>c.id===adminCard.id).votes,null,'hidden vote counts');
assert.equal((await request(rt,'PATCH',{settings:{card_author:true}},outsider)).status,400);
// Guests: no account, only the share link; identified by a random id their browser keeps.
assert.ok(retro.share_key&&retro.share_key.length>=32,'retros get a share key');
const pub=key=>`/api/public/retros/${retro.id}?key=${key}`;const guestId=crypto.randomUUID();const g={'X-Retro-Guest':guestId};
assert.equal((await request(pub('wrong'),'GET',undefined,undefined,g)).status,403,'wrong share key');
assert.equal((await request(pub(retro.share_key),'GET')).status,400,'guest id required');
r=await request(pub(retro.share_key),'GET',undefined,undefined,g);assert.equal(r.status,200,JSON.stringify(r.body));
assert.equal(r.body.can_manage,false);assert.equal(r.body.host_id,undefined);assert.equal(r.body.share_key,undefined);
r=await request(`/api/public/retros/${retro.id}/cards?key=${retro.share_key}`,'POST',{column_id:wentWell,text:'Guest card'},undefined,g);
assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.mine,true);const guestCard=r.body;
assert.equal((await request(`/api/public/retros/${retro.id}/cards/${adminCard.id}?key=${retro.share_key}`,'DELETE',undefined,undefined,g)).status,403,'guests delete only their own cards');
r=await request(`/api/public/retros/${retro.id}/cards/${guestCard.id}?key=${retro.share_key}`,'DELETE',undefined,undefined,g);assert.equal(r.status,200);
assert.equal((await request(rt,'PATCH',{settings:{allow_guests:false}},outsider)).status,200);
assert.equal((await request(pub(retro.share_key),'GET',undefined,undefined,g)).status,403,'guests turned off');
assert.equal((await request(rt,'PATCH',{settings:{allow_guests:true},rotate_key:true},outsider)).status,200);
assert.equal((await request(pub(retro.share_key),'GET',undefined,undefined,g)).status,403,'old link stops working after reset');
assert.equal((await request(rt,'PATCH',{rotate_key:true},admin)).status,200,'admins can reset too');
r=await request(rt,'PATCH',{timer:{action:'start',minutes:5}},outsider);assert.equal(r.status,200);assert.ok(r.body.timer.ends_at_ms>Date.now());
r=await request(rt,'PATCH',{timer:{action:'pause'}},outsider);assert.ok(r.body.timer.remaining_ms>0&&r.body.timer.remaining_ms<=300000);
assert.equal((await request(rt,'PATCH',{status:'closed'},outsider)).status,200);
assert.equal((await request(`${rt}/cards`,'POST',{column_id:wentWell,text:'Too late'},admin)).status,409);
r=await request('/api/retros','GET',undefined,admin);assert.equal(r.status,200);
const listed=r.body.data.find(x=>x.id===retro.id);assert.equal(listed.card_count,2);assert.equal(listed.vote_count,1);assert.equal(listed.status,'closed');
await request(`/api/workspaces/${workspace.id}/assignees/${member.id}`,'DELETE',undefined,admin);
assert.equal((await request(`/api/workspaces/${workspace.id}/tasks`,'GET',undefined,outsider)).status,403);
assert.equal((await request('/api/retros','GET',undefined,outsider)).status,200,'retros are not tied to a workspace');
assert.equal((await request('/api/retros','GET')).status,401,'signed-out users cannot read retros');
// Activity join authorizes a Discord participant without requiring a Khun Phaen account.
const activityJoin='/api/public/retros/discord-join';
const activityProof={instance_id:'i-retro-a',code:'discord-guest'};
assert.equal((await request(activityJoin,'POST',activityProof)).status,404);
r=await request('/api/retros','POST',{
  title:'Discord Retro',columns:[{title:'Ideas',color:'blue'}],
  discord_activity:{...activityProof,code:'discord-host'},
},outsider);
assert.equal(r.status,200,JSON.stringify(r.body));
const activityBoard=r.body;
assert.equal((await request(activityJoin,'POST',{...activityProof,code:'not-a-participant'})).status,403);
assert.equal((await request(activityJoin,'POST',{...activityProof,instance_id:'i-retro-b'})).status,404);
r=await request(activityJoin,'POST',activityProof);
assert.equal(r.status,200,JSON.stringify(r.body));
assert.deepEqual(r.body,{id:activityBoard.id,key:activityBoard.share_key});
const activityPath=`/api/public/retros/${r.body.id}`;
const activityKey=`?key=${r.body.key}`;
const activityGuest={'X-Retro-Guest':crypto.randomUUID()};
r=await request(`${activityPath}/cards${activityKey}`,'POST',{
  column_id:activityBoard.columns[0].id,text:'Anonymous Discord idea',
},undefined,activityGuest);
assert.equal(r.status,200,JSON.stringify(r.body));
r=await request(`/api/retros/${activityBoard.id}`,'GET',undefined,outsider);
assert.equal(r.body.cards[0].text,'Anonymous Discord idea');
assert.equal(r.body.cards[0].author,undefined);
assert.equal(r.body.cards[0].mine,false);
await request(`/api/retros/${activityBoard.id}`,'PATCH',{settings:{allow_guests:false}},outsider);
assert.equal((await request(activityJoin,'POST',activityProof)).status,409);
assert.equal((await request(activityPath+activityKey,'GET',undefined,undefined,activityGuest)).status,403);
// Moving to Action Items, merging and comments: the host (outsider) manages; a guest is an ordinary participant.
{
  r=await request('/api/retros','POST',{title:'Merge and comment',columns:[{title:'To Improve',color:'red'},{title:'Action Items',color:'purple'}]},outsider);
  assert.equal(r.status,200,JSON.stringify(r.body));const mb=r.body;const [improve,action]=mb.columns.map(c=>c.id);
  const gp=`/api/public/retros/${mb.id}`;const gk=`?key=${mb.share_key}`;const gh={'X-Retro-Guest':crypto.randomUUID()};
  const add=async(text,token,headers)=>{const x=headers?await request(`${gp}/cards${gk}`,'POST',{column_id:improve,text},undefined,headers):await request(`/api/retros/${mb.id}/cards`,'POST',{column_id:improve,text},token);assert.equal(x.status,200,JSON.stringify(x.body));return x.body;};
  const g1=await add('Slow CI',null,gh);const g2=await add('Flaky tests',null,gh);const h1=await add('No reviews',outsider);
  const mc=`/api/retros/${mb.id}/cards`;
  assert.equal((await request(`${gp}/cards/${h1.id}${gk}`,'PATCH',{column_id:action},undefined,gh)).status,403,'a guest cannot move the host card');
  r=await request(`${mc}/${g1.id}`,'PATCH',{column_id:action},outsider);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.column_id,action,'the host moves a guest card to Action Items');
  assert.equal((await request(`${mc}/${g1.id}`,'PATCH',{text:'Hijack'},outsider)).status,403,'the host cannot rewrite it');
  await request(`/api/retros/${mb.id}`,'PATCH',{settings:{allow_move:false}},outsider);
  assert.equal((await request(`${mc}/${g1.id}`,'PATCH',{column_id:improve},outsider)).status,200,'the host moves even with moving off');
  assert.equal((await request(`${gp}/cards/${g2.id}${gk}`,'PATCH',{column_id:action},undefined,gh)).status,409);
  await request(`${gp}/cards/${g2.id}/vote${gk}`,'POST',{delta:1},undefined,gh);
  r=await request(`${gp}/cards/${g2.id}/comments${gk}`,'POST',{text:'Same here'},undefined,gh);assert.equal(r.status,200,JSON.stringify(r.body));
  assert.equal(r.body.comments.length,1);assert.equal(r.body.comments[0].mine,true);assert.equal(r.body.comments[0].author,undefined);
  r=await request(`${mc}/${g2.id}/comments`,'POST',{text:'Lets fix it'},outsider);const hostComment=r.body.comments.find(c=>c.mine);
  assert.equal(r.body.comments.length,2);assert.equal(r.body.comments[0].mine,false);
  assert.equal((await request(`${gp}/cards/${g2.id}/comments/${hostComment.id}${gk}`,'DELETE',undefined,undefined,gh)).status,403);
  assert.equal((await request(`${gp}/cards/${h1.id}/merge${gk}`,'POST',{into:g1.id},undefined,gh)).status,403,'a guest cannot merge the host card');
  r=await request(`${gp}/cards/${g2.id}/merge${gk}`,'POST',{into:g1.id},undefined,gh);assert.equal(r.status,200,'a guest merges two own cards');
  assert.equal(r.body.text,'Slow CI\n\nFlaky tests');assert.equal(r.body.merged,1);assert.equal(r.body.my_votes,1);assert.equal(r.body.comments.length,2);
  r=await request(`/api/retros/${mb.id}`,'GET',undefined,outsider);assert.deepEqual(r.body.cards.map(c=>c.id).sort(),[g1.id,h1.id].sort(),'the merged card is gone');
  r=await request(`${mc}/${h1.id}/merge`,'POST',{into:g1.id},outsider);assert.equal(r.status,200,'the host merges anyone');assert.equal(r.body.merged,2);
  assert.equal((await request(`${mc}/${g1.id}/comments/${hostComment.id}`,'DELETE',undefined,outsider)).status,200);
  await request(`/api/retros/${mb.id}`,'PATCH',{settings:{allow_comments:false}},outsider);
  assert.equal((await request(`${mc}/${g1.id}/comments`,'POST',{text:'x'},outsider)).status,409);
  assert.equal((await request(`/api/retros/${mb.id}`,'DELETE',undefined,outsider)).status,200);
}
assert.equal((await request(rt,'DELETE',undefined,outsider)).status,200,'the host can delete');
r=await request('/api/retros','POST',{title:'Admin cleanup',columns:[{title:'A',color:'blue'}]},outsider);
assert.equal((await request(`/api/retros/${r.body.id}`,'DELETE',undefined,admin)).status,200);
r=await request('/api/retros/realtime-ticket','POST',{},outsider);assert.equal(r.status,200,JSON.stringify(r.body));assert.ok(r.body.ticket,'shared retro room ticket');
r=await request('/api/retros/hosts','GET',undefined,outsider);assert.equal(r.status,200);assert.ok(r.body.data.some(u=>u.id===outsiderId)&&r.body.data.every(u=>!('email' in u)),'host list has names only');
r=await request(`/api/workspaces/${workspace.room_code}/realtime-ticket`,'POST',{},admin);assert.equal(r.status,200,JSON.stringify(r.body));
const socket=new WebSocket(`${base.replace(/^http/,'ws')}/ws?ticket=${r.body.ticket}`);
const events=[];socket.addEventListener('message',e=>events.push(JSON.parse(e.data)));
await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
try {
  const taskPath=`/api/workspaces/${workspace.id}/tasks`;
  r=await request(taskPath,'POST',{title:'Persisted task',start_date:'2026-11-06',workspace_id:'forged'},admin);
  assert.equal(r.status,200,JSON.stringify(r.body));const task=r.body.task;
  assert.match(task.created_at,/^\d{4}-\d{2}-\d{2}T/);assert.equal(task.workspace_id,workspace.id);assert.equal(task.task_number,1);
  for(let i=0;i<20 && !events.some(e=>e.type==='data');i++)await new Promise(r=>setTimeout(r,50));
  assert.ok(events.some(e=>e.type==='data' && JSON.parse(e.data).id===task.id),'server event after D1 write');
  // Link preview for chat apps: public, only title/status/project/workspace, and unknown ids look like the generic page.
  {
    const share=async(ws,id)=>{const x=await fetch(`${base}/share/task?ws=${ws}&id=${id}`);return {status:x.status,type:x.headers.get('content-type'),html:await x.text()}};
    let p=await share(workspace.id,task.id);
    assert.equal(p.status,200);assert.match(p.type,/text\/html/);
    assert.ok(p.html.includes('og:title')&&p.html.includes(`content="${task.title}"`),'preview carries the task title');
    assert.ok(p.html.includes('http-equiv="refresh"')&&p.html.includes(`ws=${workspace.id}&amp;id=${task.id}`),'people are sent on to the task');
    assert.ok(!p.html.includes(String(task.description||'\u0000')),'the description is never in the preview');
    const generic=await share(workspace.id,'00000000-0000-0000-0000-000000000000');
    assert.equal(generic.status,200);assert.ok(generic.html.includes('content="Khun Phaen"'),'unknown task gets the generic card');
    assert.equal((await share(workspace.id,"a'b")).status,400);
  }
  const list=await request(taskPath,'GET',undefined,admin);assert.equal(list.body.total,1);assert.equal(list.body.tasks[0].id,task.id);
  r=await request(`${taskPath}/${task.id}`,'PUT',{title:'Updated task',project:'',duration_minutes:5,start_date:'2026-11-06',date:'2026-11-06',end_date:null,due_date:null,status:'done',priority:'high',task_type:null,category:'Development',notes:'Full form update',assignee_ids:[],sprint_id:null,is_archived:false,checklist:[],links:[],testcase_id:null,id:'forged',task_number:999},admin);
  assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.task.title,'Updated task');assert.equal(r.body.task.id,task.id);assert.equal(r.body.task.task_number,1);assert.equal(r.body.task.sprint_id,null);
  // Client-originated broadcast must never mutate D1 or be forwarded to peers.
  const count=events.filter(e=>e.type==='data').length;
  socket.send(JSON.stringify({action:'broadcast',data:JSON.stringify({entity:'task',action:'delete',id:task.id})}));
  await new Promise(r=>setTimeout(r,100));
  assert.equal(events.filter(e=>e.type==='data').length,count);
  assert.equal((await request(`${taskPath}/${task.id}`,'GET',undefined,admin)).status,200);
  assert.equal((await request(`${taskPath}/${task.id}`,'DELETE',undefined,admin)).status,200);
  assert.equal((await request(taskPath,'GET',undefined,admin)).body.total,0);
  assert.equal((await request('/api/auth/logout','POST',{},outsider)).status,200);
  assert.equal((await request('/api/auth/me','GET',undefined,outsider)).status,401);
  const firstSession=admin;
  const delivered=events.filter(e=>e.type==='data').length;
  await request('/api/auth/logout','POST',{},firstSession);
  r=await request('/api/auth/login','POST',{email:`admin-${suffix}@example.test`,password});
  admin=r.body.token;assert.ok(admin);
  assert.equal((await request(taskPath,'POST',{title:'After logout',start_date:'2026-11-06'},admin)).status,200);
  await new Promise(r=>setTimeout(r,100));
  assert.equal(events.filter(e=>e.type==='data').length,delivered,'revoked session receives no new workspace events');
  console.log('PASS: local D1 auth, UUIDs, permissions, task CRUD, server-only realtime, logout and socket revocation');
} finally {
  socket.close();
  await request(`/api/workspaces/${workspace.id}`,'DELETE',undefined,admin);
}

if (process.env.TEST_FIXTURE_PATH) await writeFile(process.env.TEST_FIXTURE_PATH, JSON.stringify({base,admin,email:`admin-${suffix}@example.test`,password}),{mode:0o600});
