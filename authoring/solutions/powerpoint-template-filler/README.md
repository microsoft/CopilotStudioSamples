---
title: PowerPoint Template Filler
parent: Solutions
grand_parent: Authoring
nav_order: 8
---
# PowerPoint Template Filler (Serverless Custom Connector)

Inspect and populate branded PowerPoint (`.pptx`) templates from Microsoft Copilot Studio (Standard harness and Microsoft Copilot harness) and Power Automate with **no external server, no Entra ID app registration, and no third-party document vendor**.

![Populated 3-slide PowerPoint briefing preview](./assets/preview-populated.png)

## Why this solution exists

Microsoft Copilot Studio currently ships no first-party PowerPoint connector or PowerPoint MCP server. Customers who want branded `.pptx` outputs from Standard agents or deterministic flows either rely on paid third-party connectors or host custom compute in Azure.

This sample brings the **Word Online "Populate a Microsoft Word template"** pattern to PowerPoint using a single stateless C# custom code file (`script.csx`, ~449 lines, `.NET Standard 2.0` / C# 7.3) that runs directly inside Power Platform's custom connector sandbox using `System.IO.Compression` and `System.Xml.Linq`.

## Architecture

```text
Copilot Studio Agent (Standard or Microsoft Copilot harness)
        │  JSON only (template path + field values via Skills trigger)
        ▼
Copilot Studio Agent Flow (Populate PowerPoint Template)
        ├── 1. Safety guard: block overwriting the source template path
        ├── 2. OneDrive for Business: Get file content using path
        ├── 3. PowerPoint Template Filler (script.csx): PopulatePresentation
        ├── 4. OneDrive for Business: Create file
        └── 5. OneDrive for Business: Create share link by path (V2)
        │  Clickable PowerPoint Web link + validation summary (never raw bytes)
        ▼
Copilot Studio Agent (Respond to the agent)
```

Keeping binary `.pptx` bytes inside the flow avoids Copilot Studio's 5 MB direct-connector payload cap (Power Automate allows up to 100 MB per message) and keeps multi-megabyte base64 strings out of the model's context window.

## What's in the solutions

Microsoft Learn documents a [known limitation](https://learn.microsoft.com/en-us/connectors/custom-connectors/customconnectorssolutions#known-limitations) when importing a custom connector and dependent flows in the same solution on a fresh environment. This sample therefore ships as **two unmanaged solutions** imported in order:

| Step | Package | Contents |
|---|---|---|
| 1 | [`PowerPointTemplateFillerConnector_1_0_0_1.zip`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/powerpoint-template-filler/solution/PowerPointTemplateFillerConnector_1_0_0_1.zip) | `PowerPoint Template Filler` custom connector (`InspectTemplate`, `PopulatePresentation`, zero outbound HTTP calls) |
| 2 | [`PowerPointTemplateFillerFlows_1_0_0_1.zip`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/powerpoint-template-filler/solution/PowerPointTemplateFillerFlows_1_0_0_1.zip) | Connection references (`pptx_powerpointtemplatefiller`, `pptx_onedriveforbusiness`), two Copilot Studio Agent Flows (`Inspect PowerPoint Template`, `Populate PowerPoint Template`) using the **When an agent calls the flow** and **Respond to the agent** (`Skills`) actions, plus the connector dependency exported by Dataverse (which resolves cleanly once step 1 is imported first) |

Additional assets in this folder:
- [`assets/BrandTemplate.pptx`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/powerpoint-template-filler/assets/BrandTemplate.pptx): Clean 3-slide branded starter briefing deck ready to upload and test.
- [`connector/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/powerpoint-template-filler/connector): Standalone OpenAPI 2.0 definition, properties, `script.csx` and C# 7.3 test harness.

## Supported template conventions

{% raw %}
1. **Selection Pane named shapes (recommended for designers):** In PowerPoint, open **Home > Select > Selection Pane** and name any text box with a `ppt.` prefix (for example `ppt.Title`, `ppt.Subtitle`, `ppt.ExecutiveSummary`). Designers keep polished templates with zero visible placeholder syntax. Newlines (`\n`) create multiple styled paragraphs preserving the first run's font, size and color.
2. **Double-brace text tokens:** Place tokens such as `{{Organization}}`, `{{Author}}` or `{{Period}}` anywhere in slide text, table cells or speaker notes. A span-aware XML coalescer rejoins tokens that desktop PowerPoint splits across `<a:r>` formatting runs while keeping surrounding styled runs (prefix and suffix) intact.
3. **Tables:** Name any table in the Selection Pane (for example `ppt.KeyMetricsTable`). `InspectTemplate` lists every table on each slide (with its Selection Pane name, row count and column count). During population, row 0 stays untouched as the styled header row, data rows clone the template's data rows (preserving alternating row shading, borders and fonts), and the table frame height updates to match the populated rows.
4. **Speaker notes:** Pass 1-based slide numbers in `notes` (for example `{"3": "Walk through all four KPI rows."}`) or place `{{tokens}}` inside existing speaker notes. Notes are resolved through each slide's `.rels` relationship so reordered decks stay accurate.
{% endraw %}

## Prerequisites and notes

- **Licensing:** Custom connectors require a Power Platform Premium entitlement (or Copilot Studio capacity/entitlement when invoked from an agent).
- **Placeholder host & DLP:** The connector OpenAPI definition uses a placeholder host (`pptx-template.contoso.internal`) that is never called because custom code handles every operation locally with zero outbound HTTP calls. If your environment's Data Loss Prevention (DLP) policy separates uncertified custom connectors from OneDrive for Business, allow `pptx-template.contoso.internal` in the same Business group as OneDrive for Business (or SharePoint if you swap the file actions).
- **Data handling:** No third-party SaaS vendor receives presentation bytes. Processing runs in memory inside your Microsoft Power Platform environment's custom-code sandbox with zero outbound calls. Both flows use the Copilot Studio `Skills` trigger (not an anonymous HTTP endpoint), so only authorized Copilot Studio agents in your environment can call them.
- **Resilience:** `Populate PowerPoint Template` includes a path-string guard against saving back to the same path as the source template, returns `outputpath` and `summaryjson` even if tenant sharing policy blocks `Create share link by path (V2)`, and returns structured `status: "error"` + `errormessage` outputs when an input JSON field or connector call fails.
- **v1 scope:** Mutates existing template slides, tables and speaker notes in place (`ZipArchiveMode.Update`, leaving embedded images untouched). Dynamic slide cloning, chart workbook creation and SmartArt are intentionally out of scope for v1 to keep OpenXML output repair-free.

## Setup

1. Download both solution packages from [`solution/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/powerpoint-template-filler/solution):
   - [`PowerPointTemplateFillerConnector_1_0_0_1.zip`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/powerpoint-template-filler/solution/PowerPointTemplateFillerConnector_1_0_0_1.zip)
   - [`PowerPointTemplateFillerFlows_1_0_0_1.zip`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/powerpoint-template-filler/solution/PowerPointTemplateFillerFlows_1_0_0_1.zip)
2. Open [make.powerapps.com](https://make.powerapps.com) > **Solutions** > **Import solution**, and import **`PowerPointTemplateFillerConnector_1_0_0_1.zip`** first.
3. Open **Connections** > **New connection** > search **PowerPoint Template Filler** > select **Create** (no credentials required).
4. Return to **Solutions** > **Import solution**, and import **`PowerPointTemplateFillerFlows_1_0_0_1.zip`**. Bind **PowerPoint Template Filler** to the connection from step 3 and **OneDrive for Business** to your account.
5. Open the imported flows solution and turn on **Inspect PowerPoint Template** and **Populate PowerPoint Template**.
6. Upload [`BrandTemplate.pptx`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/powerpoint-template-filler/assets/BrandTemplate.pptx) to OneDrive (for example `/Templates/BrandTemplate.pptx`) and create a `/Generated` folder.
7. In Copilot Studio (Standard harness or Microsoft Copilot harness), open your agent > **Tools** > **Add a tool** > **Flow** and attach **Inspect PowerPoint Template** and **Populate PowerPoint Template**.

### Swap OneDrive for SharePoint

Both flows isolate file I/O to the first and last actions. To read templates from a team SharePoint library, replace **Get file content using path**, **Create file** and **Create share link by path (V2)** with the equivalent first-party SharePoint actions.

## Sample agent flow inputs

{% raw %}
```json
{
  "Template file path": "/Templates/BrandTemplate.pptx",
  "Output folder path": "/Generated",
  "Output file name": "Q4-Executive-Briefing.pptx",
  "Tokens JSON": "{\"Organization\":\"Calderbrook University & Trust\",\"Author\":\"AI Workforce Team\",\"Date\":\"December 2026\",\"Period\":\"Q4 2026\"}",
  "Shapes JSON": "{\"ppt.Title\":\"Q4 AI Workforce Executive Briefing\",\"ppt.Subtitle\":\"Serverless PowerPoint Template Automation in Copilot Studio\",\"ppt.ExecutiveSummary\":\"Board pack preparation dropped from 4 hours to 90 minutes across 12 trustees.\\nBrand templates stay inside Microsoft cloud with zero third-party SaaS connectors.\\nStandard harness agents, Microsoft Copilot harness agents and Power Automate all reuse the same flow.\"}",
  "Tables JSON": "{\"ppt.KeyMetricsTable\":[[\"Board Pack Prep Time\",\"2.0 hrs\",\"1.5 hrs\",\"Ahead\"],[\"Grant Briefing Decks\",\"20\",\"26\",\"Ahead\"],[\"Template Brand Compliance\",\"95%\",\"100%\",\"Ahead\"],[\"Active Agent Makers\",\"15\",\"22\",\"Ahead\"]]}",
  "Notes JSON": "{\"3\":\"Walk trustees through all four Q4 KPI rows and confirm Q1 expansion.\"}"
}
```
{% endraw %}

## Local compilation and tests

The standalone connector files live under [`connector/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/powerpoint-template-filler/connector) with a local C# 7.3 test harness that compiles `script.csx` against a `ScriptBase` stub:

```bash
dotnet run --project connector/tests/ScriptTests.csproj
```

The 46 assertions verify slide ordering (including reversed `sldIdLst` decks and rejecting unresolved slide relationships), split-run token coalescing with prefix/suffix `a:rPr` style preservation, literal ISO timestamp preservation (`DateParseHandling.None`), multi-line Selection Pane shapes, header-only and multi-row table population with alternating shading and synced frame height, `.rels`-based speaker notes with content verification, base64-encoded `OperationId` headers, and fail-closed HTTP 400 checks for wrong-shaped JSON/tables, invalid XML control characters, DTD/XXE payloads and oversized XML entries (> 10 MB). `script.csx` is also verified to build with zero warnings against `netstandard2.0` / C# 7.3.
