const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../pilot");

const record = (status, task, hour=12, date="2026-12-14") => ({
  id: date + status + hour, agent:"Hermes", status, task,
  created_at: date + "T" + String(hour).padStart(2,'0') + ":03:00-05:00"
});
const now = P.eastern("2026-12-14T19:00:00-05:00");
const proposal = "Improve cache handling. Approval required.";
const data = [
  record("Daily report", "MIASI daily report for 2026-12-14 || Infrastructure: n8n: not checked || Websites: Main: HTTP 200 | App: HTTP 503 || Noon: 18 passed, 0 failed || 3 PM: " + proposal + " || This summary used no AI credits",18),
  record("Improvement proposal",proposal,15),
  record("Code checks passed","Arena 123abcd | 18 passed, 0 failed | API and mission tests"),
  record("Website check","Main: HTTP 200 | App: HTTP 503",9),
  record("Infrastructure check","Vercel success | n8n: not checked",6)
];

test("maps the actual status names, independent of words in a daily summary", () => {
  assert.deepEqual(data.map(P.jobId),["daily","proposal","code","web","infra"]);
  assert.equal(P.jobId({...data[3],agent:"Another agent"}),"other");
  assert.equal(P.jobId(record("Completed","Arena abc123 | 18 passed, 0 failed | API and mission tests")),"code");
});

test("reads the double-pipe daily format without losing nested single-pipe results or notes", () => {
  const groups = P.reportSections(data[0].task);
  assert.deepEqual(groups.map(g => g.id),["infra","web","code","proposal","notes"]);
  assert.deepEqual(groups[1].items,["Main: HTTP 200","App: HTTP 503"]);
  assert.equal(groups[4].items[0],"This summary used no AI credits");
  assert.equal(P.reportSections("Unstructured message")[0].items[0],"Unstructured message");
  assert.equal(P.reportSections("Noon: ")[0].items[0],"No data reported");
});

test("flags genuine failures, gaps and approvals once, including the source on missing costs", () => {
  const d = P.dashboard(data,now,{});
  assert.deepEqual(d.alerts.map(a => [a.kind,a.text]), [
    ["failed","App: HTTP 503"],["missing","n8n: not checked"],["approval",proposal]
  ]);
  assert.equal(P.issues(record("Daily report","Costs: Not available"))[0].text,"Costs: Not available");
  assert.equal(P.severity("no successful report available today"),"missing");
  assert.equal(P.severity("No proposal today. A verified noon test result is required."),"missing");
  assert.equal(P.severity("Human verification required"),"review");
  assert.equal(P.severity("Site: connection failed"),"failed");
  assert.equal(P.result(data[2]),"passed");
  assert.equal(P.result(record("Code checks failed","18 passed, 1 failed")),"failed");
  assert.equal(P.result(record("Website check","Site: HTTP 200")),"passed");
  assert.equal(P.severity("0 errors, no issues, 0 failed"),"reported");
  assert.equal(P.result(record("Infrastructure check",null)),"missing");
});

test("newer checks supersede yesterday’s findings and a local decision closes the quoted proposal", () => {
  const checked = record("Website check","App: HTTP 200",9,"2026-12-15");
  const {alerts} = P.dashboard([checked,...data],P.eastern(checked.created_at),{[data[1].id]:{choice:"Approved"}});
  assert.equal(alerts.some(a => ["failed","approval"].includes(a.kind)),false);
  assert.equal(P.dashboard([],now,{}).alerts.filter(a=>a.kind === 'missing').length,5);
});

test("a distinct older outstanding proposal remains discoverable", () => {
  const old = record("Improvement proposal","Add a test. Approval required.",15,"2026-12-13");
  const {alerts} = P.dashboard([...data,old],now,{});
  assert.equal(alerts.filter(a=>a.kind === 'approval').length,2);
});

test("a report of no new proposal is not an approval request", () => {
  const none = record("Improvement proposal","No new proposal. The Activity Report test coverage improvement was already reported for this code snapshot.",15);
  assert.deepEqual(P.issues(none),[]);
  assert.equal(P.result(none),"reported");
  assert.equal(P.issues(record("Improvement proposal","No proposals today.",15)).length,0);
  assert.equal(P.issues(record("Improvement proposal","Add a new proposal flow for retries.",15))[0].kind,"approval");
});

test("a job becomes late after the grace period and next runs follow Miami time across DST", () => {
  const job = P.jobs[0];
  const yesterday = record("Infrastructure check","ok",6,"2026-12-13");
  assert.equal(P.overdue(job,yesterday,P.eastern("2026-12-14T11:14:00Z")),false);
  assert.equal(P.overdue(job,yesterday,P.eastern("2026-12-14T11:15:00Z")),true);
  assert.equal(P.nextRun(job,P.eastern("2026-03-08T09:59:00Z")),"Today · 6:00 AM");
  assert.equal(P.nextRun(job,P.eastern("2026-03-08T10:00:00Z")),"Tomorrow · 6:00 AM");
  assert.equal(P.nextRun(job,P.eastern("2026-11-01T10:59:00Z")),"Today · 6:00 AM");
  assert.equal(P.eastern("2026-12-14T05:01:00Z").minutes,1);
});

test("the run record separates on-time, late, missed, upcoming and untracked slots", () => {
  const at = P.eastern("2026-12-14T16:41:00-05:00");
  const history = [
    record("Website check","Main: HTTP 200",9),
    { ...record("Infrastructure check","Vercel success",6), created_at:"2026-12-14T06:47:00-05:00" },
    record("Daily report","MIASI daily report || Websites: Main: HTTP 200",18,"2026-12-13"),
    record("Code checks passed","Arena 123abcd | 18 passed, 0 failed",12,"2026-12-13"),
    { ...record("Code checks passed","Arena 123abcd | manual run",12,"2026-12-13"), id:"manual", created_at:"2026-12-13T08:00:00-05:00" }
  ];
  const log = P.runLog(history,at,3);
  const states = day => day.cells.map(c => c.state);
  assert.deepEqual(log.days.map(d => d.day),["2026-12-14","2026-12-13","2026-12-12"]);
  assert.deepEqual(states(log.days[0]),["late","ran","missed","missed","upcoming"]);
  assert.equal(log.days[0].cells[0].late,47);
  // The first report ever loaded is the Dec 13 manual run at 8 AM. Earlier slots are unknown, not missed.
  assert.deepEqual(states(log.days[1]),["untracked","missed","ran","missed","ran"]);
  assert.equal(log.days[1].cells[2].row.id,"2026-12-13Code checks passed12");
  assert.equal(log.days[1].cells[2].extra,1);
  assert.deepEqual(states(log.days[2]),Array(5).fill("untracked"));
  assert.deepEqual([log.ran,log.due,log.late,log.missed],[4,8,1,4]);
  assert.deepEqual([log.days[0].ran,log.days[0].due],[2,4]);
  // A manual run before the scheduled time never stands in for the scheduled run.
  const manual = { ...record("Code checks passed","Arena 123abcd | manual",12), id:"early", created_at:"2026-12-14T11:00:00-05:00" };
  const afternoon = { ...record("Code checks passed","Arena 123abcd | 18 passed, 0 failed",12), id:"slow", created_at:"2026-12-14T13:30:00-05:00" };
  const noon = list => P.runLog(list,at,1).days[0].cells[2];
  assert.deepEqual([noon([manual]).state,noon([manual]).row,noon([manual]).early.id],["missed",null,"early"]);
  assert.deepEqual([noon([afternoon,manual]).state,noon([afternoon,manual]).late,noon([afternoon,manual]).row.id],["late",90,"slow"]);
  assert.equal(noon([{ ...manual, created_at:"2026-12-14T11:57:00-05:00" }]).state,"ran");
  const waiting = P.runLog(history,P.eastern("2026-12-14T15:10:00-05:00"),1).days[0].cells[3];
  assert.equal(waiting.state,"due");
  assert.equal(P.runLog([],at,1).days[0].cells[0].state,"untracked");
});

test("findings that repeat one message across projects are grouped, others stay separate", () => {
  const infra = record("Infrastructure check","A: GitHub unavailable, Vercel unavailable | B: GitHub visible, Vercel success | C: GitHub unavailable, Vercel unavailable | n8n: not checked",6);
  const groups = P.grouped(P.dashboard([infra],P.eastern(infra.created_at),{}).alerts.filter(a => a.row === infra));
  assert.deepEqual(groups.map(g => [g.names,g.message]),[
    [["A","C"],"GitHub unavailable, Vercel unavailable"],[["n8n"],"not checked"]
  ]);
  assert.deepEqual(P.grouped([{ kind:"missing", text:"No result for the latest scheduled run.", section:"web" }])[0].names,[]);
});

test("extra checks raise findings from their latest report only and stay out of the Run Record", () => {
  const row = (id, status, task, created_at) => ({ id, agent: "Hermes", status, task, created_at });
  const rows = [
    row(3, "Build status", "EM Riders: Static checks failed on 2026-12-10 | Grants MIA: builds passing", "2026-12-23T18:01:00Z"),
    row(2, "Grant deadlines", "Website Improvement Grant: warning, closes in 5 days", "2026-12-23T13:01:00Z"),
    row(1, "Build status", "Grants MIA: Sweep failed on 2026-12-20", "2026-12-22T18:01:00Z")
  ];
  assert.deepEqual(rows.map(P.jobId), ["other", "other", "other"]);
  const now = P.eastern("2026-12-23T19:00:00Z");
  const found = P.dashboard(rows, now, {}).alerts.filter(a => a.section === "other");
  assert.deepEqual(found.map(a => [a.kind, a.text]), [
    ["failed", "EM Riders: Static checks failed on 2026-12-10"],
    ["review", "Website Improvement Grant: warning, closes in 5 days"]
  ]);
  const later = P.dashboard(rows, P.eastern("2026-12-24T19:00:00Z"), {}).alerts.filter(a => a.section === "other" && a.kind === "missing");
  assert.equal(later.length, 2, "a check that stops reporting is flagged");
});

test("written pieces are never mistaken for a scheduled job or mined for findings", () => {
  const row = (id, status, task) => ({ id, agent: "Hermes", status, task, created_at: "2026-12-23T13:0" + id + ":00Z" });
  const rows = [
    row(3, "Morning brief", "Infrastructure failed twice and the website is down, a proposal needs approval."),
    row(2, "Build in public", "Could not write this: the model run failed."),
    row(1, "Weekly story", "Bookings fell this week. No errors in the data.")
  ];
  assert.deepEqual(rows.map(P.jobId), ["other", "other", "other"]);
  const found = P.dashboard(rows, P.eastern("2026-12-23T19:00:00Z"), {}).alerts.filter(a => a.section === "other");
  assert.deepEqual(found.map(a => [a.kind, a.text]), [["failed", "Build in public: Could not write this: the model run failed."]]);
});

test("the report card counts loaded runs per task and reads either agent name", () => {
  const rows = [...data, record("Data freshness","Site: updated today",7), { ...record("Website check","Main: HTTP 200",9,"2026-12-13"), agent:"Knox" }];
  const card = P.tally(rows);
  assert.equal(card.length, P.jobs.length + P.watches.length + P.writings.length);
  assert.equal(card.find(t => t.id === "web").runs, 2);
  assert.equal(card.find(t => t.title === "Data freshness").runs, 1);
  assert.equal(card.find(t => t.title === "Weekly story").last, null);
  assert.equal(P.agentName({agent:"Hermes"}), "Knox");
  assert.equal(P.agentName({agent:"Scout"}), "Scout");
});

test("a report is compared with the run before it", () => {
  const before = record("Website check","Main: HTTP 200 | Board: HTTP 200 | Old: HTTP 200",9,"2026-12-12");
  const after = record("Website check","Main: HTTP 200 | Board: HTTP 503",9,"2026-12-13");
  assert.deepEqual(P.compare(before,after).map(l => l.sign + l.text), [" Main: HTTP 200","-Board: HTTP 200","+Board: HTTP 503","-Old: HTTP 200"]);
  assert.ok(P.compare(before,before).every(l => l.sign === " "));
  assert.equal(P.headline(after), "1 of 2 sites up");
  assert.equal(P.headline(record("Code checks passed","Arena 2f7fe3b | 36 passed, 0 failed",12)), "36 passed, 0 failed");
});
