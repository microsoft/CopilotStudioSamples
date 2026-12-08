#!/usr/bin/env node
// Creates what Agent Office needs in a SharePoint site. Safe to run again: existing items are left alone.
//
//   npm install -g @pnp/cli-microsoft365
//   m365 setup        (once, creates an Entra app registration for the CLI)
//   m365 login
//   node scripts/provision.mjs --site https://contoso.sharepoint.com/sites/agent-office [--sample] [--invoices]
//
//   --sample    adds rows that play one invoice run, so you can see a live character without any agent
//   --invoices  also creates the Invoices library with the folders used by the sample Invoice Agent
import { execSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({
  options: {
    site: { type: 'string' },
    list: { type: 'string', default: 'AgentStatus' },
    'agent-key': { type: 'string', default: 'invoice-agent' },
    sample: { type: 'boolean', default: false },
    invoices: { type: 'boolean', default: false }
  }
});
const fail = m => { console.error(m); process.exit(1); };
if (!/^https:\/\/[^/\s"']+\/[^\s"']+$/.test(a.site ?? '')) fail('--site is missing. Example: --site https://contoso.sharepoint.com/sites/agent-office');
const site = a.site.replace(/\/+$/, ''), origin = new URL(site).origin, sitePath = new URL(site).pathname;

let token = process.env.SPO_TOKEN;
if (!token) {
  try { token = execSync(`m365 util accesstoken get --resource "${origin}" --output text`, { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim().replace(/^"|"$/g, ''); }
  catch { fail('Could not get a token. Install CLI for Microsoft 365 and run: m365 login'); }
}

async function api(path, body) {
  const res = await fetch(`${site}/_api/web/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json;odata=nometadata', 'Content-Type': 'application/json;odata=nometadata' },
    body: body && JSON.stringify(body)
  });
  if (res.status === 404 && !body) return null;
  const text = await res.text();
  if (!res.ok) fail(`HTTP ${res.status} on ${path}\n${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}
const quoted = s => encodeURIComponent(s.replace(/'/g, "''"));
const byTitle = t => `lists/getbytitle('${quoted(t)}')`;

const FIELDS = {
  AgentId: '<Field Type="Text" Name="AgentId" StaticName="AgentId" DisplayName="AgentId" MaxLength="255" />',
  State: '<Field Type="Choice" Name="State" StaticName="State" DisplayName="State" Format="Dropdown" FillInChoice="FALSE"><Default>working</Default><CHOICES><CHOICE>working</CHOICE><CHOICE>waiting_approval</CHOICE><CHOICE>waiting_chat</CHOICE><CHOICE>error</CHOICE><CHOICE>idle</CHOICE></CHOICES></Field>',
  Task: '<Field Type="Note" Name="Task" StaticName="Task" DisplayName="Task" NumLines="3" RichText="FALSE" />',
  Trigger: '<Field Type="Text" Name="Trigger" StaticName="Trigger" DisplayName="Trigger" MaxLength="255" />',
  RunId: '<Field Type="Text" Name="RunId" StaticName="RunId" DisplayName="RunId" MaxLength="255" />',
  ActionUrl: '<Field Type="Text" Name="ActionUrl" StaticName="ActionUrl" DisplayName="ActionUrl" MaxLength="255" />'
};

let list = await api(`${byTitle(a.list)}?$select=Id`);
if (list) console.log(`List ${a.list}: already there`);
else { list = await api('lists', { Title: a.list, BaseTemplate: 100, Description: 'Status rows written by agents and shown in Agent Office' }); console.log(`List ${a.list}: created`); }

const have = new Set((await api(`${byTitle(a.list)}/fields?$select=InternalName`)).value.map(f => f.InternalName));
for (const [name, xml] of Object.entries(FIELDS)) {
  if (have.has(name)) continue;
  await api(`${byTitle(a.list)}/fields/createfieldasxml`, { parameters: { SchemaXml: xml } });
  await api(`${byTitle(a.list)}/defaultview/viewfields/addviewfield('${name}')`, {});
  console.log(`  column ${name}: added`);
}

if (a.invoices) {
  if (await api(`${byTitle('Invoices')}?$select=Id`)) console.log('Library Invoices: already there');
  else { await api('lists', { Title: 'Invoices', BaseTemplate: 101 }); console.log('Library Invoices: created'); }
  for (const f of ['To approve', 'Approved', 'Rejected']) {
    const path = `${sitePath}/Invoices/${f}`;
    const found = await api(`GetFolderByServerRelativePath(decodedurl='${quoted(path)}')?$select=Exists`);
    if (!found?.Exists) { await api(`folders/AddUsingPath(decodedurl='${quoted(path)}')`, {}); console.log(`  folder ${f}: created`); }
  }
}

if (a.sample) {
  const run = `sample-${Date.now()}`;
  const rows = [
    ['working', 'New e-mail: "Invoice INV/09/2026"'],
    ['working', 'Read the data: Northwind, INV/09/2026, 12400.00'],
    ['working', 'Uploading INV-09-2026.pdf to /Invoices/To approve'],
    ['waiting_approval', 'Waiting for approval: payment of 12400.00 EUR to Northwind']
  ];
  for (const [State, Task] of rows) {
    await api(`${byTitle(a.list)}/items`, { Title: Task.slice(0, 60), AgentId: a['agent-key'], State, Task, Trigger: 'E-mail from anna@contoso.com', RunId: run });
  }
  console.log(`Sample rows: ${rows.length} added for agent ${a['agent-key']}`);
}

console.log(`\nDone. List ID: ${list.Id}`);
