---
title: Migration guide
parent: Employee Self-Service
nav_order: 5
---
# Employee Self-Service samples migration guide

The Employee Self-Service samples have a new home in the **Employee Self-Service Agent Developer Kit (ADK)**. If you have been using the Workday or facilities management samples here, please use the ADK samples going forward.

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

The `EmployeeSelfServiceAgent/ESSEvaluationSamples/` resources are being migrated to `samples/ESSEvaluationSamples/` in ADK's `main-ca` branch through [ADK migration PR #546](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/pull/546). The PR is currently open; continue using the samples here until it is merged.

You can [preview the evaluation samples in the migration branch](https://github.com/microsoft/Employee-Self-Service-Agent-Developer-Kit/tree/samples/migrate-ess-evaluation-samples/samples/ESSEvaluationSamples). In ADK, both `StarterTestSets/` and `TemplatedTestSets/` are grouped under `Resources/`. The 24 CSV test sets and both reference documents retain their original contents.

## Update your references

1. Open the ADK samples for your agent type using the table above, or follow the Facilities or evaluation links in this guide. For evaluation samples, wait for the migration PR to merge before switching your references to `main-ca`.
2. Find the sample you use and follow its README for prerequisites, setup, and testing instructions.
3. Update your bookmarks and any links in your documentation to point to the corresponding ADK sample before December 31, 2026.

[Back to Employee Self-Service samples](../)
