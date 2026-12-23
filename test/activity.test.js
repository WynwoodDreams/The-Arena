const {test,afterEach} = require("node:test");
const assert = require("node:assert/strict");
const list = require("../api/activity/list");
const report = require("../api/activity/report");
const {before,cursorFor} = require("../lib/activity_list");
const original = global.fetch, env = {...process.env};
afterEach(() => { global.fetch = original; process.env = {...env}; });
function mock() {
  process.env.ARENA_ACCESS_KEY = "test-access";
  process.env.MIASI_SUPABASE_URL = "https://test.invalid";
  process.env.MIASI_SUPABASE_SECRET_KEY = "test-service";
  return {
    req:{method:"GET",headers:{"x-arena-key":"test-access"},query:{}},
    res:{headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(body){this.body=body;return this;}}
  };
}
test("private history requires a key and rejects invalid cursors before fetching",async () => {
  const {req,res}=mock();
  global.fetch = () => assert.fail("unexpected request");
  req.headers={};
  await list(req,res);
  assert.equal(res.code,401);
  assert.equal(res.headers["Cache-Control"],"no-store");
  req.headers["x-arena-key"]="test-access";
  req.query.before="x&select=foo";
  await list(req,res);
  assert.equal(res.code,400);
  assert.equal(before(["value"]),null);
});

test("activity history pages without losing timestamp ties or the 201st record",async () => {
  const {req,res}=mock();
  const rows=Array.from({length:201},(_,i)=>({
    id:"00000000-0000-0000-0000-"+String(201-i).padStart(12,"0"),
    created_at:"2026-12-14T18:00:00.111222+00:00"
  }));
  global.fetch=async url => {
    const q=new URL(url).searchParams;
    assert.equal(q.get("order"),"created_at.desc,id.desc");
    assert.equal(q.get("limit"),"201");
    if (req.query.before) {
      assert.equal(q.get("or"),"(created_at.lt."+rows[199].created_at+",and(created_at.eq."+rows[199].created_at+",id.lt."+rows[199].id+"))");
    }
    return new Response(JSON.stringify(req.query.before ? rows.slice(200) : rows));
  };
  await list(req,res);
  assert.equal(res.code,200);
  assert.equal(res.body.activities.length,200);
  assert.equal(res.body.next,cursorFor(rows[199]));
  req.query.before=res.body.next;
  await list(req,res);
  assert.equal(res.body.next,null);
  assert.deepEqual(res.body.activities,[rows[200]]);
});

test("current Hermes ingestion still accepts a minimal empty Supabase response",async () => {
  const {req,res}=mock();
  req.method="POST";
  req.body={agent:"Hermes",status:"Daily report",task:"Infrastructure: no data",executionTimeMs:2,tokenUsage:0,cost:0};
  global.fetch=async (_,opts)=>{
    assert.equal(opts.method,"POST");
    const [row]=JSON.parse(opts.body);
    assert.equal(row.task,req.body.task);
    assert.equal(row.cost,0);
    return new Response(null,{status:201});
  };
  await report(req,res);
  assert.equal(res.code,201);
  assert.deepEqual(res.body,{success:true,missing:["model","tokenUsage","cost"]});
});

const meter = require('../api/activity/meter');

test('Meter protects aggregates and stores only supported settings, outside job history', async () => {
  const {req,res} = mock();
  let record;
  global.fetch = async (url, options) => {
    const query = new URL(url).searchParams;
    if (options.method === 'POST') {
      [record] = JSON.parse(options.body);
      return new Response(null, {status:201});
    }
    if (query.get('agent') === 'eq.arena-meter-v1') {
      assert.equal(query.get('limit'), '1');
      return Response.json([record]);
    }
    if (query.get('agent') === 'eq.arena-talk-v1') return Response.json([{id:'c1',token_usage:900,cost:0.0001}]);
    if (query.get('agent') === 'eq.arena-usage-v1') return Response.json([{id:'u1',token_usage:5,task:'{"id":"cron_a","title":"Infra"}'},{id:'u2',task:'broken'}]);
    assert.equal(query.get('agent'), 'not.in.(arena-meter-v1,arena-talk-v1,arena-usage-v1)');
    return Response.json([]);
  };
  await meter({...req, headers:{}},res);
  assert.equal(res.code,401);
  const models = [['example',3,450,10]];
  const body = {models, settings:{'model.max_tokens':2048, password:'omit'}};
  await meter({...req, method:'POST', body},res);
  assert.equal(res.code,201);
  assert.equal(record.agent,'arena-meter-v1');
  assert.equal(record.token_usage,0);
  await meter(req,res);
  assert.deepEqual(res.body.snapshot, {models,settings:{'model.max_tokens':2048}});
  assert.equal(res.body.chats[0].token_usage,900);
  assert.deepEqual(res.body.sessions, [{id:'cron_a',token_usage:5,title:'Infra'}]);
  await list(req,res);
  assert.deepEqual(res.body.activities,[]);
});

test('invalid snapshots and reserved report names never reach storage', async () => {
  const {req,res} = mock();
  req.method = 'POST';
  global.fetch = () => assert.fail('unexpected write');
  for (const models of [null, [['a',1,-1,0]], [['a',1,2,3],['a',2,1,0]]]) {
    await meter({...req,body:{models}},res);
    assert.equal(res.code,400);
  }
  for (const sessions of [[], [{id:'a b'}], [{id:'a',tokens:-1,cost:0,start:'2026-12-23',end:'2026-12-23'}], [{id:'a',tokens:1,cost:0,start:'2026-12-23',end:'2026-12-22'}]]) {
    await meter({...req,body:{sessions}},res);
    assert.equal(res.code,400);
  }
  for (const agent of ['arena-meter-v1','arena-talk-v1','arena-usage-v1']) {
    await report({...req,body:{agent,status:'test',executionTimeMs:0,tokenUsage:1,cost:0}},res);
    assert.equal(res.code,400);
  }
});

test('snapshot writes work on the original activity schema without run_id', async () => {
  const {req,res} = mock();
  let calls = 0;
  global.fetch = async (_, options) => {
    calls++;
    if (calls === 1) return Response.json({code:'PGRST204',message:"Could not find the 'run_id' column"}, {status:400});
    assert.equal('run_id' in JSON.parse(options.body)[0],false);
    return new Response(null,{status:201});
  };
  await meter({...req,method:'POST',body:{models:[['demo',1,2,3]]}},res);
  assert.equal(res.code,201);
  assert.equal(calls,2);
});

test('a report is told what it lacks, and a script can say it used no AI', async () => {
  const {req,res} = mock();
  let record;
  global.fetch = async (_, options) => { [record] = JSON.parse(options.body); return new Response(null,{status:201}); };
  const send = body => report({...req,method:'POST',body:{agent:'Hermes',status:'Check',executionTimeMs:900,tokenUsage:0,cost:0,...body}},res);
  await send({});
  assert.deepEqual([res.code,res.body.missing,record.model],[201,['model','tokenUsage','cost'],null]);
  await send({model:'None'});
  assert.deepEqual([res.body.missing,record.model],[[],'none']);
  await send({model:'openai/gpt-oss-20b',tokenUsage:50,executionTimeMs:0});
  assert.deepEqual(res.body.missing,['cost','executionTimeMs']);
});

test('finished sessions are stored together, without anything beyond their figures', async () => {
  const {req,res} = mock();
  let records;
  global.fetch = async (_, options) => { records = JSON.parse(options.body); return new Response(null,{status:201}); };
  const s = {id:'cron_a_1',title:'Infra',model:'m',start:'2026-12-23T11:00:00Z',end:'2026-12-23T11:00:30Z',tokens:10,cost:0.01,included:false,prompt:'private'};
  await meter({...req,method:'POST',body:{sessions:[s,{...s,id:'cron_a_2'}]}},res);
  assert.deepEqual([res.code,records.length,records[0].execution_time_ms,records[0].token_usage],[201,2,30000,10]);
  assert.doesNotMatch(JSON.stringify(records),/private/);
});
