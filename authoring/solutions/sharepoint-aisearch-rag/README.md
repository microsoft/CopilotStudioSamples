---
title: SharePoint RAG with Azure AI Search
parent: Solutions
grand_parent: Authoring
nav_order: 8
---
# SharePoint RAG with Azure AI Search

Ground a Copilot Studio agent on a large SharePoint document library through Azure AI Search, with
cited answers. Ingestion uses the Azure AI Search **Import data** wizard (SharePoint via Logic Apps).
Retrieval uses the **Azure AI Search connector** as an agent tool.

The wizard and the connector work, but their defaults break on real libraries: files in subfolders
are skipped, files with the same name overwrite each other, image-only PDFs become junk chunks, and
some tool settings fail silently. This sample packages the fixes, scripts that apply and verify
them, and a synthetic test library with an eval set, so you can prove retrieval works before you
hand the agent over.

![Architecture: SharePoint library, Logic App ingestion, Azure OpenAI embeddings, Azure AI Search index, Copilot Studio agent with the Azure AI Search connector tool](./assets/architecture.png)

## When to use this pattern

Check the native options first. Native SharePoint knowledge in Copilot Studio is simpler, honors
SharePoint permissions and needs no Azure resources.

| Use this pattern when | Prefer native SharePoint knowledge when |
|---|---|
| Not every user has a Microsoft 365 Copilot license | Users are licensed and the library is small to medium |
| Azure AI Search isn't available as a knowledge source in your cloud, but the connector is (see [US Government feature availability](https://learn.microsoft.com/microsoft-copilot-studio/requirements-licensing-gcc)) | You need answers trimmed to each user's SharePoint permissions |
| The library is large (tens of thousands of files) and you must audit exactly which files were indexed | Most content is scanned drawings or images |

{: .warning }
> The index has no access control lists. Everyone who can use the agent can retrieve every indexed
> chunk. Use one index per audience, or add security-trimming filters.

## What's in this sample

| Path | Purpose |
|---|---|
| [`scripts/patch_workflow.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/patch_workflow.py) | Applies the ingestion fixes to the Logic App JSON the wizard creates. Idempotent; never edits the input file |
| [`scripts/check_index.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/check_index.py) | Read-only index health check: key, fields, vector dimensions, vectorizer, file count, empty chunks, missing links |
| [`scripts/query_test.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/query_test.py) | Retrieval test: runs each answer-key question as the same vector query the connector uses |
| [`scripts/generate_corpus.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/generate_corpus.py) | Builds a 10-file synthetic engineering library with nested folders, duplicate file names, revisions and a scanned PDF |
| [`scripts/make_eval_csv.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/make_eval_csv.py) | Converts the answer key into a Copilot Studio evaluation test set |
| [`workflow/workflow-reference.json`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/workflow/workflow-reference.json) | A patched workflow to compare against (connection IDs are placeholders) |
| [`solution/EngineeringKnowledgeAgent_1_0_0_1.zip`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/solution/EngineeringKnowledgeAgent_1_0_0_1.zip) | Unmanaged solution with the agent, its instructions and the preconfigured Azure AI Search tool. Endpoint and index name are placeholders |
| [`agent/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/sharepoint-aisearch-rag/agent) | The same agent instructions and Search Text input description as plain text, for building the agent by hand |
| [`test-data/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/sharepoint-aisearch-rag/test-data) | Answer key (10 cases, including 2 correct abstains) and the evaluation CSV |

The scripts need Python 3.10 or later. Only `generate_corpus.py` needs packages:
`pip install -r scripts/requirements.txt`. The search scripts read the key from the
`AZURE_SEARCH_API_KEY` environment variable and never print it.

## Prerequisites

| Item | Requirement |
|---|---|
| Azure | Contributor on a resource group |
| Azure AI Search | Basic tier or higher |
| Azure OpenAI | A standalone Azure OpenAI resource with an embedding deployment, for example `text-embedding-3-small`. The wizard lists Azure OpenAI resources only |
| SharePoint | A document library you can read, outside locations with encrypting sensitivity labels |
| Copilot Studio | An environment where you can create agents and use the Azure AI Search connector |

## Build steps

### 1. Prepare the test library

```text
python scripts/generate_corpus.py --out ./work
```

Upload the folders under `work/pilot-corpus` to the library, keeping the folder structure. Keep the
answer key out of the library.

### 2. Run the Import data wizard

In [Azure AI Search, select **Import data**](https://learn.microsoft.com/azure/search/search-how-to-index-logic-apps)
and choose SharePoint (Logic Apps). Pick your library, your Azure OpenAI embedding deployment and an
index name. Keep the default chunking. The wizard creates a Logic App and the index.

### 3. Add `source_url` to the index

Index > **Fields** > add `source_url` (`Edm.String`, retrievable).

### 4. Patch the Logic App

Copy the JSON from the Logic App's **Code view** to `work/workflow.json`, then run:

```text
python scripts/patch_workflow.py work/workflow.json work/workflow-patched.json
```

Paste the patched JSON back into Code view and save. Then open the designer and switch every
SharePoint action to **your own** connection.

### 5. Add the query vectorizer

Index > **Vector profiles** > edit the profile > add an
[Azure OpenAI vectorizer](https://learn.microsoft.com/azure/search/vector-search-how-to-configure-vectorizer)
that uses the same deployment and model as ingestion.

### 6. Run ingestion and verify

Run the Logic App. The scanned PDF should take the `No_extracted_text` branch. Then:

```powershell
$env:AZURE_SEARCH_API_KEY = Read-Host "Admin key"
python scripts/check_index.py --endpoint https://<service>.search.windows.net --index <index> --expected-files 9
python scripts/query_test.py --endpoint https://<service>.search.windows.net --index <index> --answer-key test-data/answer-key.csv
```

Nine of the ten files contain text. Fix every `FAIL` and every retrieval `MISS` before you build the
agent: a miss here is an ingestion or index problem, and no instruction change will fix it.

### 7. Build the agent

**Option A: import the solution.**

1. In [Power Apps](https://make.powerapps.com) > **Solutions** > **Import solution**, select
   `solution/EngineeringKnowledgeAgent_1_0_0_1.zip`.
2. When prompted for the Azure AI Search connection, create one with your service endpoint
   (`https://<service>.search.windows.net`) and an admin key (test) or Microsoft Entra ID (production).
3. Open **Engineering Knowledge Agent** in Copilot Studio > **Tools** > **Search engineering documents**
   and replace the Index Name `your-index-name` with your index.
4. Test in the test pane, then publish.

**Option B: build it by hand.** Create an agent, turn off general knowledge and web search, paste
[`agent/instructions.txt`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/agent/instructions.txt),
and add the Azure AI Search connector as a tool named **Search engineering documents** with the
natural-language vector search action.

Either way, the tool should end up with these settings:

| Setting | Value |
|---|---|
| Connection | Access key with an admin key (test), or Microsoft Entra ID (production) |
| Credentials to use | Maker-provided credentials |
| Search Text | Dynamically fill with AI. Replace the input description with [`agent/search-text-description.txt`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/agent/search-text-description.txt) |
| Vectorized Fields | Power Fx formula: `["text_vector"]` |
| Select Fields | Power Fx formula: `["chunk","title","parent_id","chunk_id","source_url"]` |
| Index Name | Your index name |
| Number of nearest neighbors (k) | 5 |
| Top | 5 |

{: .important }
> Vectorized Fields and Select Fields are table inputs. A plain string is silently dropped, and the
> raw vectors are then returned to the model. Enter them as Power Fx formulas.

### 8. Evaluate

Import [`test-data/eval-test-set.csv`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/test-data/eval-test-set.csv)
in Copilot Studio > **Evaluation** and run it. The evaluator can score a correct abstain answer as a
failure on answer quality, so check those two cases by hand.

## The fixes at a glance

| # | Symptom | Fix |
|---|---|---|
| 1 | Files in subfolders are never indexed | Include nested items in **Get files** (`patch_workflow.py`) |
| 2 | Key error on periods, or one file overwrites another with the same name | Key = URL-safe base64 of the full path + chunk index (`patch_workflow.py`) |
| 3 | An image-only PDF becomes an empty chunk that matches random questions | Gate chunk, embed and index on extracted text (`patch_workflow.py`) |
| 4 | The agent can't link to the source file | Add `source_url` and map the SharePoint link (portal + `patch_workflow.py`) |
| 5 | The Logic App fails for everyone except its creator | Switch SharePoint actions to your own connection |
| 6 | Your embedding resource isn't listed in the wizard | Use a standalone Azure OpenAI resource |
| 7 | Labelled files fail with "DRM encrypted document is not yet supported" | Keep content outside encrypting sensitivity labels |
| 8 | Natural-language vector queries return nothing | Add a query-time vectorizer to the vector profile |
| 9 | The connection test fails with a query key | Use an admin key (test) or Microsoft Entra ID |
| 10 | The tool asks each user to sign in | Use maker-provided credentials |
| 11 | Raw vectors reach the model and answers degrade | Enter table inputs as Power Fx formulas |
| 12 | Right question, wrong documents | Stop the AI from adding guessed IDs or quotes to the search text |

## Known limitations

- **No per-user security trimming.** See the warning above.
- **No OCR.** Scanned PDFs and drawings are skipped. Add Azure AI Document Intelligence or an OCR skill.
- **Revisions are indexed side by side.** The instructions prefer the latest approved revision, but
  pure vector ranking can put a superseded revision first. Add `revision` and `status` fields to
  filter on, or use hybrid search with semantic ranking.
- **Deletes aren't handled.** The workflow adds and updates chunks only. Recreate the index or add a
  delete step, and schedule a recurrence for freshness.

## Related reading

- Blog walkthrough: [From Question to Cited Answer: SharePoint RAG with Azure AI Search in Copilot Studio](https://microsoft.github.io/mcscatblog/posts/sharepoint-rag-azure-ai-search/)
- [Use a Logic Apps workflow for automated indexing](https://learn.microsoft.com/azure/search/search-how-to-index-logic-apps)
- [Add Azure AI Search as a knowledge source](https://learn.microsoft.com/microsoft-copilot-studio/knowledge-azure-ai-search)
