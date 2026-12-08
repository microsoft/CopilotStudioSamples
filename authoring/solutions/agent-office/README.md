---
title: Agent Office
parent: Solutions
grand_parent: Authoring
nav_order: 8
---
# Agent Office: see what your autonomous agents are doing

An autonomous Copilot Studio agent that processes invoices with a human approval, and a live view of its work.
The agent reports each step with a tool. A SharePoint web part shows every agent as a character in a pixel-art office: working, waiting for an approval, stuck or free.

![Pixel-art office with agents at desks, one waiting for an approval and one with an error](./assets/agent-office.png)

Try the [live demo with simulated data](https://bartoszwawrzyniak.github.io/copilot-studio-agent-office/), no installation needed.

## What it demonstrates

| Copilot Studio pattern | Where |
|---|---|
| Autonomous start | A cloud flow reacts to a new e-mail and starts the agent with the Copilot Studio connector |
| Agent flows as tools | `Report status` and `Save invoice and ask for approval` use the trigger **When an agent calls the flow** |
| Human in the loop | Invoices above a limit wait for an approval in Teams or Outlook |
| Long-running work | The tool replies to the agent first, then waits for the approval and finishes the job on its own |
| Near real-time observability | Status rows written by the agent and its flows appear at the next refresh, without waiting for conversation transcripts |

## How it works

```mermaid
flowchart LR
    M[New e-mail with an invoice] --> T[Trigger flow]
    T --> A[Invoice Agent]
    A -->|tool| R[Report status]
    A -->|tool| S[Save invoice and<br>ask for approval]
    T --> L[(AgentStatus list)]
    R --> L
    S --> L
    L --> W[Agent Office web part]
```

1. An e-mail with "Invoice" in the subject and an attachment starts the trigger flow.
2. The agent reads the supplier, invoice number and amount from the message and reports its steps.
3. The second tool saves the attachment in SharePoint. Above the limit it starts an approval, below the limit it approves automatically.
4. After the decision the flow moves the file, replies to the sender and sets the agent to `idle`.

## What's in the sample

| Folder | Content |
|---|---|
| [`sourcecode/solution`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/agent-office/sourcecode/solution) | Invoice Agent, two agent flows and the trigger flow |
| [`sourcecode/web-part`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/agent-office/sourcecode/web-part) | Agent Office web part, SharePoint Framework 1.23.2 |
| [`scripts`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/agent-office/scripts) | Creates the list and library, and packages the solution for your tenant |
| [`assets`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/agent-office/assets) | Screenshot and a fictional test invoice |

There is no ready-made `.zip`. The flows need your site address, list ID and approver, and `build-solution.mjs` writes them in before packaging.

## Prerequisites

- A Power Platform environment with Dataverse, Copilot Studio and Copilot Credits, and permission to import solutions.
- A licence that covers the connectors used: SharePoint, Office 365 Outlook, Approvals and Microsoft Copilot Studio.
- A SharePoint Online site where you are an owner, and an app catalog you can upload to.
- Node.js 22.14 or newer, below 23.
- [CLI for Microsoft 365](https://pnp.github.io/cli-microsoft365/) for the provisioning script. You can also create the list by hand.

## Setup

Run the commands from the `agent-office` folder.

### 1. Create the status list and the library

```bash
npm install -g @pnp/cli-microsoft365
m365 setup
m365 login
node scripts/provision.mjs --site https://contoso.sharepoint.com/sites/agent-office --invoices
```

`m365 setup` is needed only once and registers an Entra app for the CLI. Add `--sample` to create test rows that imitate one invoice run. The script prints the list ID.

To do it by hand, create a list named `AgentStatus` with the columns below, and a document library named `Invoices` with the folders `To approve`, `Approved` and `Rejected`.

| Column | Type |
|---|---|
| `AgentId` | Single line of text |
| `State` | Choice: `working`, `waiting_approval`, `waiting_chat`, `error`, `idle` |
| `Task` | Multiple lines of text, plain |
| `Trigger` | Single line of text |
| `RunId` | Single line of text |
| `ActionUrl` | Single line of text |

### 2. Package and import the agent

```bash
node scripts/build-solution.mjs --site https://contoso.sharepoint.com/sites/agent-office --list-id 00000000-0000-0000-0000-000000000000 --approver you@contoso.com
```

Optional parameters: `--limit 5000`, `--currency EUR`, `--agent-key invoice-agent`, `--time-zone "Central European Standard Time"`.

1. In [make.powerapps.com](https://make.powerapps.com) open a development environment and import `AgentOffice.zip` under **Solutions**.
2. Create the four connections when prompted.
3. Make sure both agent flows are on.
4. Open **Invoice Agent** in Copilot Studio, check its two tools and the model, then publish it.
5. Turn on **Trigger Invoice Agent (new e-mail)**. It is off after import on purpose.

### 3. Install the web part

```bash
cd sourcecode/web-part
npm install
npm run build
```

1. Upload `sharepoint/solution/agent-office.sppkg` to the app catalog and add the app to your site.
2. Add the **Agent Office** web part to a page in the same site as the list.
3. Select **Office settings**, find Leon, enter `invoice-agent` as the **Agent ID** and tick **Live**.

The other characters play scripted demo scenarios until you connect them.

### 4. Test it

Send a message to the mailbox used in the Outlook connection and attach [the test invoice](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/agent-office/assets/INV-09-2026-Northwind.pdf):

> **Subject:** Invoice INV/09/2026
>
> Supplier: Northwind. Invoice number: INV/09/2026. Amount: 12400.00 EUR.

Leon walks to the desk, reports the steps and waits for your approval.

## Connect your own agent

Any agent can appear in the office if it adds rows to the list.

1. Copy the `Report status` flow and put a different text in `AgentId`.
2. Add the flow to your agent as a tool.
3. Tell the agent when to call it: `working` before each step, `error` when it cannot continue, `idle` when it is done.
4. Add a character with the same Agent ID in **Office settings**.

Let flows report the steps they perform themselves, such as waiting for an approval. These rows then do not depend on the model calling a tool.

## Known limitations

- The agent reads the subject and the message preview, not the attached PDF.
- Invoices below the limit are approved automatically without checking the supplier, and the flow replies to the sender. Add your own validation before production.
- Everyone who can read the list sees task descriptions and senders. Do not write confidential data there.
- The office shows up to eight agents and reads the newest 300 rows.
- The web part loads fonts from Google Fonts.

## Author

[Bartosz Wawrzyniak](https://github.com/bartoszwawrzyniak). The sample is also maintained at [copilot-studio-agent-office](https://github.com/bartoszwawrzyniak/copilot-studio-agent-office).
