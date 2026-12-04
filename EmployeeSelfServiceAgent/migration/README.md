---
title: Migration guide
parent: Employee Self-Service
nav_order: 5
---
# Employee Self-Service samples migration guide

The Employee Self-Service samples have a new home in the **Employee Self-Service Agent Developer Kit (ADK)**. Use the destinations below for Workday, facilities management, and evaluation resources. Evaluation resources have a remaining document-copy issue described below.

> **Important:** This `EmployeeSelfServiceAgent/` folder will be deleted by **December 31, 2026**. Please update your bookmarks and any links to these samples before that date so you can find them in their new location.

## Choose the right samples

To help you find the right version, choose your agent type below. Custom Engine Agent (CEA) and Declarative Agent (DA) Preview samples are on the `main-ca` branch. Generally available (GA) Declarative Agent samples are on the `main` branch.

| Your agent | New sample location |
| --- | --- |
| Custom Engine Agent (CEA) | [Browse CEA samples (`main-ca` branch)](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/tree/main-ca/samples) |
| Declarative Agent (DA) Preview | [Browse DA Preview samples (`main-ca` branch)](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/tree/main-ca/samples) |
| Declarative Agent (DA), generally available (GA) | [Browse DA GA samples (`main` branch)](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/tree/main/samples) |

## Facilities samples

The `EmployeeSelfServiceAgent/Facilities/` samples have already been migrated to [Facilities in ADK (`main-ca` branch)](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/tree/main-ca/samples/Facilities). Use that location for the facilities management topics and setup instructions.

## ESS evaluation samples

The evaluation resources are already present in [ESS Evaluation Samples in ADK (`main-ca` branch)](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/tree/main-ca/solutions/ess-maker-skills/src/examples/ess-samples/ESSEvaluationSamples), including all 24 CSV test sets, the README, and both reference documents. ADK also includes a multi-turn evaluation template and updated evaluation guidance, so a second full migration is not needed.

However, evaluation migration is **not yet complete**: the two reference documents in ADK have corrupted file headers and must be replaced with intact binary copies from [the original StarterTestSets folder (archived revision)](https://github.com/microsoft/CopilotStudioSamples/tree/6a2b3db625cbb1e9364412aa9fa566bc20521a95/EmployeeSelfServiceAgent/ESSEvaluationSamples/StarterTestSets):

- `KeepingYourWorkDeviceSafeFromSpyware-specificKnowledge.docx`
- `TimeOffPolicy-specificKnowledge.docx`

Until those copies are repaired and verified to open, use the original documents and retain them before this folder is deleted. The CSV test sets preserve the same record counts, expected responses, test methods, and passing scores; six files have prompt punctuation or wording changes. Follow the ADK README for test-set customization and safety-evaluation limitations.

## Update your references

1. Open the ADK samples for your agent type using the table above, or follow the Facilities or evaluation links in this guide.
2. Find the sample you use and follow its README for prerequisites, setup, and testing instructions.
3. Update your bookmarks and any links in your documentation to point to the corresponding ADK sample before December 31, 2026.

[Back to Employee Self-Service samples](../)
