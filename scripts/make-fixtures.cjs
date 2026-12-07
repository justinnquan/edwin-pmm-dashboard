/* Writes scripts/fixtures/*: synthetic files in the exact layouts of the real
   exports, with made-up numbers. Re-run with `node scripts/make-fixtures.cjs`.
   Never put a real figure in here — the repository is public. */
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "fixtures");
fs.mkdirSync(dir, { recursive: true });
const W = (n, s) => fs.writeFileSync(path.join(dir, n), s);
const BOM = "﻿";

// Power BI Active Users: Sunday weeks from Jul 26 2026. The test treats it as
// exported Wed Nov 18 2026, so the week of Nov 15 is in progress.
{
  const rows = [];
  let ytd = 0;
  const start = Date.UTC(2026, 6, 26);
  const wau = [40, 90, 1500, 9000, 7000, 8800, 9200, 9300, 9100, 8000, 8600, 9900, 9400, 9000, 9300, 9500, 3500];
  wau.forEach((w, i) => {
    ytd += Math.round(w * 0.35) + (i < 4 ? w : 0);
    const d = new Date(start + i * 7 * 864e5).toISOString().slice(0, 10);
    rows.push(`${d} 00:00:00,${ytd},${w}`);
  });
  W("pbi-active.csv", BOM + "Week,Total Active Users,Weekly Active Users\n" + rows.join("\n") + "\n");
}

W(
  "pbi-boards.csv",
  BOM +
    `Board Name,Licensed Admins,Grade 1-8 Classrooms,Secondary Teachers (FTE),Total Classroom Teachers,Licensed Teachers,Logged In Teachers,Login Rate,Invited Students
Thunder Bay Catholic District School Board,4,300,120,420,900,380,90%,150
Toronto District School Board,40,9000,4000,13000,30000,11000,85%,4000
Toronto Catholic District School Board,20,3000,1500,4500,7000,3100,69%,1200
Algoma District School Board,5,400,200,600,950,510,85%,300
Waterloo Region District School Board,2,2000,900,2900,30,12,0%,0
Provincial and Demonstration Schools,1,,,,80,40,,10
`
);

W(
  "pbi-subjects.csv",
  BOM +
    `Subject and Grade,Department Subject,Grade,Interactions
English/Language,English,9,5000
English/Language,"English: First Nations, Métis, and Inuit Studies",11,1200
English/Language,Language,3,8000
Mathematics,Mathematics,6,15000
Mathematics,Mathematics,Multi,700
Science,Science and Technology,5,6000
Social Studies,Social Studies,4,3000
Other,The Arts,2,400
`
);

// Malformed like the real one: an unquoted thousands comma splits the number.
W("pbi-total.csv", BOM + "Total Classroom Teachers,teachers\n12,345\n");

W(
  "pardot-email.csv",
  BOM +
    `260901 - MKT - Nurt - Teacher - ON - Example September Newsletter,
View email,
Report,
,
12.34%,
Delivery Rate,
Campaign,Example Newsletter - 2025+
Subject,Example subject line - tips from Edwin!
Content Type,Marketing Email
Started At,2026-09-30 6:15
Created By,Example Person
Sent To,"Commercial Team Internal , Master Edwin Active Teacher List 26/27"
Suppressed From,Marketing Email Suppression List 26/27
Total Sent,"10,500"
Total Bounced,3 Soft and 12 hard
Total Delivered,"10,485"
Total HTML Opens,"3,100"
Unique HTML Opens,"2,400"
HTML Open Rate,22.89%
Total Clicks,410
Unique Clicks,300
Total Opt Outs,20
Prospects on Recipient Lists,"12,000"
Suppressed Prospects,"1,500"
`
);

W(
  "pardot-email-unknown-list.csv",
  BOM +
    `261020 - MKT - Nurt - Teacher - ON - Example Webinar Invite,
Subject,Join our example webinar
Started At,2026-10-20 9:00
Sent To,Example Not Yet Logged In List 26/27
Total Delivered,"4,000"
Unique HTML Opens,900
Unique Clicks,80
`
);

const drip = (k, dropStage2) =>
  BOM +
  `"Name","Sent","Delivered","Hard Bounces","Soft Bounces","HTML Opens","Total Clicks","CTR"
"Stage 4 Email 3 - Onboarding Drip 2026",${30 * k},${29 * k},0,1,${12 * k},${2 * k},"5.17%"
"Stage 1 Email 2 - Onboarding Drip 2026",${700 * k},${690 * k},5,2,${300 * k},${50 * k},"7.84%"
"Stage 1 Email 3 - Onboarding Drip 2026",${600 * k},${590 * k},4,2,${220 * k},${40 * k},"9.13%"
` +
  (dropStage2 ? "" : `"Stage 2 Email 1 - Onboarding Drip 2026",${140 * k},${138 * k},1,1,${60 * k},${10 * k},"8.08%"\n`) +
  `"Completion Email  - Onboarding Drip 2026",${25 * k},${25 * k},0,0,${12 * k},${5 * k},"22.38%"
`;
W("pardot-automation-1.csv", drip(10, false));
W("pardot-automation-2.csv", drip(12, true));

W(
  "pardot-program.csv",
  BOM +
    `"Program Summary","Total Prospects Started Program","Total Prospects Completed Program","Completed Percentage"
"Welcome Drip Campaign (26/27)",5000,0,"0.00%"
,,,
"Step Type","Step Name","Asset Name","Sent","Skipped","Delivered","Delivery Rate","Unique Opens","Open Rate","Unique Clicks","CTR","Click to Open Rate","Opt-Outs","Opt-Out Rate","Total Bounces","Bounce Rate"
"Send Email","Send Email (1)","Stage 1 Email 2 - Onboarding Drip 2026",4000,0,3990,"99.75%",1500,"37.59%",200,"5.01%","13.33%",10,"0.25%",10,"0.25%"
"Send Email","Send Email (2)","Stage 1 Email 3 - Onboarding Drip 2026",3000,0,2990,"99.67%",1000,"33.44%",150,"5.02%","15.00%",5,"0.17%",10,"0.33%"
"Send Email","Send Email (9)","Stage 1 Email 3 - Onboarding Drip 2026",10,0,10,,2,,1,,,0,,0,
,,"Summary",7010,0,6990,"99.71%",2502,"35.79%",351,"5.02%","14.03%",15,"0.21%",20,"0.29%"
`
);

W(
  "yesware-step.csv",
  BOM +
    `Example Sequence for Principals
Automated Email 1
2%
Reply Rate
60%
Open Rate
1%
Click Rate
8
Replied
0
Scheduled
400
Delivered
0
Skipped
Subject
Example subject for principals
Email Body
"Hi {!First Name},"

"This is an example body, with a comma, that must not be stored."
Example attachment.pdf120.0 KB
`
);

// Pardot email summaries stacked in one file (made-up numbers): a Canada send
// with a language suffix, a send split into three groups over two days, the
// same name re-sent three weeks later (its own send), and an Alberta principal
// send (no audience rule for that segment).
{
  const block = (title, sent, sb, hb, opensT, opensU, clicksT, clicksU, out) => {
    const delivered = sent - sb - hb;
    const pc = (n, d) => ((n / d) * 100).toFixed(2) + "%";
    const q = (n) => (n >= 1000 ? `"${n.toLocaleString("en-US")}"` : String(n));
    return [
      `${title},`,
      `Total Sent,${q(sent)}`,
      `Total Queued,0`,
      `Total Bounced,${sb} Soft and ${hb} hard`,
      `Total Delivered,${q(delivered)}`,
      `Total Failed,0`,
      `Delivery Rate,${pc(delivered, sent)}`,
      `Total HTML Opens,${q(opensT)}`,
      `Unique HTML Opens,${q(opensU)}`,
      `HTML Open Rate,${pc(opensU, delivered)}`,
      `Total Clicks,${q(clicksT)}`,
      `Total Click Through Rate,${pc(clicksT, delivered)}`,
      `Unique Clicks,${q(clicksU)}`,
      `Unique Click Through Rate,${pc(clicksU, delivered)}`,
      `Click to Open Ratio,${pc(clicksU, opensU)}`,
      `Total Opt Outs,${out}`,
      `Opt Out Rate,${pc(out, delivered)}`,
      `Total Spam Complaints,0`,
      `Spam Complaint Rate,0.00%`,
      `Prospects on Recipient Lists,${q(sent + 500)}`,
      `Suppressed Prospects,${q(400)}`,
      `Unmailable Prospects,100`,
      `Duplicate Prospects,0`,
      `,`,
    ].join("\r\n");
  };
  W(
    "pardot-emails.csv",
    [
      block("260920 - MKT - Engage - Teacher - CAN - Example Webinar Invite - EN", 2000, 0, 20, 600, 500, 80, 50, 4),
      block("261103 - MKT - Nurt - Teacher - ON - Example Tips Email Group 1", 1000, 1, 2, 400, 300, 120, 90, 2),
      block("261105 - MKT - Nurt - Teacher - ON - Example Tips Email Group 2", 1000, 2, 1, 380, 280, 100, 80, 1),
      block("261105 - MKT - Nurt - Teacher - ON - Example Tips Email Group 3", 1000, 0, 0, 420, 320, 130, 100, 3),
      block("261124 - MKT - Nurt - Teacher - ON - Example Tips Email Group 1", 1000, 0, 0, 300, 250, 60, 40, 1),
      block("261124 - MKT - Nurt - Teacher - ON - Example Tips Email Group 2", 1000, 0, 0, 310, 260, 70, 50, 1),
      block("261201 - MKT - Engage - Principal - AB - Example Leaders Note", 300, 0, 0, 200, 150, 30, 20, 0),
    ].join("\r\n") + "\r\n"
  );
}

// Yesware campaigns stacked in one sheet, as the .xlsx saves to CSV: a blank
// first row, rates as fractions, a 0% click rate (not tracked), registrations.
W(
  "yesware-sheet.csv",
  [
    "",
    "Example Family Sessions 10/14/2026 Campaign",
    "0.02", "Reply Rate", "0.6", "Open Rate", "0", "Click Rate", "6", "Replied", "0", "Scheduled", "300", "Delivered", "0", "Skipped",
    "45", "Registrations from email",
    "",
    "Example Leaders Community: Spring 11/2/2026 Campaign",
    "0.01", "Reply Rate", "0.5", "Open Rate", "0.2", "Click Rate", "3", "Replied", "0", "Scheduled", "300", "Delivered", "0", "Skipped",
    "30", "Registrations from email",
  ]
    .map((l) => (l.includes(",") || l.includes(":") ? `"${l}"` : l))
    .join("\r\n") + "\r\n"
);

// Ministry report tabs, as exported (made-up numbers). The Nov 18 column is
// pre-laid for the rest of term and blank, as in the real report.
W(
  "edu-adoption.csv",
  `Week of,7-Oct-26,14-Oct-26,21-Oct-26,28-Oct-26,4-Nov-26,11-Nov-26,18-Nov-26
Total Board Users Licensed (#),"200,000"," 201,000 ","202,000","203,000","204,000","205,000",
Total Teachers Licensed (#),"60,000"," 60,500 ","61,000","61,500","62,000","62,500",
Total Non-Teacher Users Licensed (#),"140,000","140,500","141,000","141,500","142,000","142,500",0
Total Active Board Users (#),"30,000","32,000","34,000","36,000","38,000","40,000",
Total Active Teacher Users (#),"25,000","27,000","29,000","31,000","33,000","35,000",
Total Active Non-Teacher Users (#),"5,000","5,000","5,000","5,000","5,000","5,000",
Total Teachers that Logged In (#),"40,000","43,000","46,000","49,000","52,000","55,000",
`
);

{
  const blocks = ["October 7, 2026", "October 14, 2026", "October 21, 2026", "October 28, 2026", "November 4, 2026", "November 11, 2026"];
  const FIELDS = ["Board Users (#)", "Board Active Users (#)", "Teacher Users (#)", "Teacher Users that Logged In (#)", "Teacher Active Users (#)"];
  let t = ",," + blocks.map((b) => `"Data as of ${b}",,,,`).join(",") + "\n";
  t += "School Board,Classification," + blocks.map(() => FIELDS.join(",")).join(",") + "\n";
  const boards = [
    ["Algoma DSB", "Public English", 900],
    ["Toronto DSB", "Public English", 30000],
    ["Toronto CDSB", "Separate English", 7000],
    ["Thunder Bay CDSB", "Separate English", 900],
    ["Example Unmatched Board", "Public English", 100],
  ];
  for (const [n, c, u] of boards)
    t +=
      `${n},${c},` +
      blocks
        .map((_, i) => {
          const f = 0.4 + i * 0.05;
          return [u * 2, Math.round(u * f * 0.8), u, Math.round(u * f), Math.round(u * f * 0.7)].join(",");
        })
        .join(",") +
      "\n";
  W("edu-boards.csv", t);
}

W(
  "edu-courses.csv",
  `,Week of,7-Oct-26,14-Oct-26,21-Oct-26,28-Oct-26,4-Nov-26,11-Nov-26,18-Nov-26
Level,Course,Available Courses,Available Courses,Available Courses,Available Courses,Available Courses,Available Courses,Available Courses
EN Elementary,Total,40,40,41,41,42,42,0
EN Elementary,Mathematics,8,8,8,8,8,8,
EN Elementary,Language,8,8,9,9,10,10,
EN Secondary,Total,120,120,121,121,122,122,0
EN Secondary,"First Nations, Métis & Inuit Studies",4,4,4,4,4,4,
`
);

W(
  "edu-resources.csv",
  `,,Week of,7-Oct-26,14-Oct-26,21-Oct-26,28-Oct-26,4-Nov-26,11-Nov-26,18-Nov-26
Level,Course,Expected Total of Teachers (EDU),Teachers that accessed,Teachers that accessed,Teachers that accessed,Teachers that accessed,Teachers that accessed,Teachers that accessed,Teachers that accessed
EN Elementary,Total,,20000,22000,24000,26000,28000,30000,
EN Elementary,Mathematics,,8000,9000,10000,11500,12500,13500,
EN Elementary,Language,,7000,7500,8000,8500,9000,9500,
EN Elementary,Extended French,,n/a - not yet available,,,,,,
EN Secondary,Total,,5000,5500,6000,6500,7000,7500,
`
);

// CST tracker. The download's real columns are NOT confirmed: these follow the
// tracker's board table, plus one column no alias should match.
W(
  "cst-latest.csv",
  `Profile,Board,Lead,Classrooms,Users,1D,5D,10D,20D,Since Aug 1,DAU/MAU,WAU/MAU,Tier,Mystery Column
Thriving,Algoma DSB,Lead A,600,500,12%,30%,45%,60%,83%,0.15,0.48,T2,x
Cooling,Toronto DSB,Lead B,13000,9000,8%,22%,35%,50%,69%,0.11,0.40,T1,y
Building,Toronto CDSB,Lead B,4500,2800,9%,25%,37%,52%,62%,0.12,0.42,T1,z
`
);
{
  let h = "Date,Board,1D,5D,10D,20D,Since Aug 1\n";
  for (let d = 2; d <= 13; d++) {
    const day = `2026-11-${String(d).padStart(2, "0")}`;
    for (const b of ["Algoma DSB", "Toronto DSB"]) h += `${day},${b},${10 + (d % 3)}%,${25 + (d % 4)}%,40%,55%,${60 + d}%\n`;
  }
  W("cst-history.csv", h);
}

// CST tracker download, as confirmed on the Dec 2026 pull: three files.
// d1–d20 and aug1 are COUNTS of teachers. Made-up boards and numbers.
{
  const head = "board,lead,tier,classrooms,accounts,ever,d1,d5,d10,d20,aug1";
  const B = [
    ["Algoma DSB", "Lead A", "T2", 600, 700, 520],
    ["Toronto DSB", "Lead B", "T1", 13000, 15000, 9400],
  ];
  const rows = [];
  ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30"].forEach((day, i) =>
    B.forEach(([b, l, t, cls, acc, ever]) => {
      const aug1 = Math.round(ever * 0.95);
      rows.push([day, b, l, t, cls, acc, ever, Math.round(aug1 * (0.1 + i * 0.01)), Math.round(aug1 * 0.3), Math.round(aug1 * 0.45), Math.round(aug1 * 0.6), aug1].join(","));
    })
  );
  const NL = String.fromCharCode(10);
  W("cst-ken-history.csv", "date," + head + NL + rows.join(NL) + NL);
  W("cst-ken-boards.csv", head + NL + rows.slice(-2).map((r) => r.split(",").slice(1).join(",")).join(NL) + NL);
  W(
    "cst-ken-windows.csv",
    "date,s1,s5,s10,s20,prev1,prev5,prev10,prev20,prevwk,updated" + NL +
      "2026-11-30,2026-11-30,2026-11-24,2026-11-17,2026-11-03,2026-11-27,2026-11-23,2026-11-16,,2026-11-23,2026-12-01T13:00:00Z" + NL
  );
}

// Power BI "Other Provinces Board Level Data": recognised and set aside.
W(
  "pbi-other.csv",
  BOM +
    `Account Name,Parent Account,Licensed Admins,Purchased Teachers,Licensed Teachers,% of Purchased Invited,Logged In Teachers,Teacher Login Rate,Licensed Support,Invited Students
Example School Dist #1,"",3,200,180,90.0%,120,66.7%,2,40
Example Catholic Schools - St Example,,1,50,45,90.0%,30,66.7%,0,10
`
);

console.log("Wrote", fs.readdirSync(dir).length, "fixtures to", dir);
