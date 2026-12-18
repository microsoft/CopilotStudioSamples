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

The wizard's default settings assume a flat library with unique file names and text-based files.
Engineering libraries often have nested folders, reused file names, revisions and scanned PDFs, and
the connector tool has table inputs that need to be entered as formulas. This sample packages the
configuration changes for that kind of content, scripts that apply and verify them, and a synthetic
test library with an eval set, so you can prove retrieval works before you hand the agent over.

![Architecture: SharePoint library, Logic App ingestion, Azure OpenAI embeddings, Azure AI Search index, Copilot Studio agent with the Azure AI Search connector tool](./assets/architecture.png)

## When to use this pattern

Check the native options first. Native SharePoint knowledge in Copilot Studio is simpler, honors
SharePoint permissions and needs no Azure resources.

| Use this pattern when | Prefer native SharePoint knowledge when |
|---|---|
| Everyone who uses the agent may see everything you index (or you keep one index per audience) | Answers must be trimmed to each user's SharePoint permissions |
| Azure AI Search isn't available as a knowledge source in your cloud, but the connector is (see [US Government feature availability](https://learn.microsoft.com/microsoft-copilot-studio/requirements-licensing-gcc)) | The library is small to medium and you don't need to audit what's indexed |
| The library is large (tens of thousands of files) and you must audit exactly which files were indexed | Most content is scanned drawings or images |

SharePoint knowledge works for users without a Microsoft 365 Copilot license. Without one, generative
answers process files only up to 7 MB, so check that limit against your library. See
[SharePoint knowledge sources don't return results](https://learn.microsoft.com/troubleshoot/power-platform/copilot-studio/knowledge/sharepoint-no-response#file-size-limits-for-sharepoint-generative-answers).

{: .warning }
> The index has no access control lists. Everyone who can use the agent can retrieve every indexed
> chunk. Use one index per audience, or add security-trimming filters.

## What's in this sample

| Path | Purpose |
|---|---|
| [`scripts/patch_workflow.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/patch_workflow.py) | Applies the ingestion changes to the Logic App JSON the wizard creates. Idempotent; never edits the input file |
| [`scripts/check_index.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/check_index.py) | Read-only index health check: key, fields, vector dimensions, vectorizer, file count, empty chunks, missing links |
| [`scripts/query_test.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/query_test.py) | Retrieval test: runs each answer-key question as the same vector query the connector uses |
| [`scripts/generate_corpus.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/generate_corpus.py) | Builds a 10-file synthetic engineering library with nested folders, duplicate file names, revisions and a scanned PDF |
| [`scripts/make_eval_csv.py`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/scripts/make_eval_csv.py) | Converts the answer key into a Copilot Studio evaluation test set |
| [`workflow/workflow-reference.json`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/workflow/workflow-reference.json) | A patched workflow to compare against (connection IDs are placeholders) |
| [`solution/EngineeringKnowledgeAgent_1_0_0_1.zip`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/solution/EngineeringKnowledgeAgent_1_0_0_1.zip) | Unmanaged solution with the agent, its instructions and the preconfigured Azure AI Search tool. Endpoint and index name are placeholders |
| [`sourcecode/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/sharepoint-aisearch-rag/sourcecode) | Unpacked source of the solution (`pac solution unpack`) |
| [`agent/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/sharepoint-aisearch-rag/agent) | The same agent instructions and Search Text input description as plain text, for building the agent by hand |
| [`test-data/`](https://github.com/microsoft/CopilotStudioSamples/tree/main/authoring/solutions/sharepoint-aisearch-rag/test-data) | Answer key (10 cases, including 2 correct abstains) and the evaluation CSV |

The scripts need Python 3.10 or later. Only `generate_corpus.py` needs packages:
`pip install -r scripts/requirements.txt`. The search scripts read the key from the
`AZURE_SEARCH_API_KEY` environment variable and never print it.

## Prerequisites

| Item | Requirement |
|---|---|
| Azure | Contributor on a resource group |
| Azure AI Search | Any tier with API key authentication (Free works for a test). Basic or higher if the wizard connections use a managed identity |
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

Run the Logic App. The scanned PDF should take the `No_extracted_text` branch.

{: .note }
> The wizard's trigger is a sliding window (every 20 minutes by default). After the first run, it
> picks up only files modified within the window, so files that already ran through the unpatched
> workflow aren't reprocessed. To reindex them, re-upload the files and wait for the next window.

Then:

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
> Vectorized Fields and Select Fields are table inputs. Enter them as Power Fx formulas. A plain
> string isn't read as a table, so the tool returns every field, including the raw vectors.

### 8. Evaluate

Import [`test-data/eval-test-set.csv`](https://github.com/microsoft/CopilotStudioSamples/blob/main/authoring/solutions/sharepoint-aisearch-rag/test-data/eval-test-set.csv)
in Copilot Studio > **Evaluation** and run it. The evaluator can score a correct abstain answer as a
failure on answer quality, so check those two cases by hand.

## Configuration changes at a glance

| # | Default or starting point | Setting for this content |
|---|---|---|
| 1 | Depending on the template version, **Get files** may list only the top level of the library | Include nested items explicitly in **Get files** (`patch_workflow.py`) |
| 2 | The document key is built from the file name, which can contain periods (not valid in a key) and repeat across folders | Key = URL-safe base64 of the full path + chunk index (`patch_workflow.py`) |
| 3 | Every file is chunked, including image-only PDFs with no extracted text | Gate chunk, embed and index on extracted text (`patch_workflow.py`) |
| 4 | The index has no field for the source file link | Add `source_url` and map the SharePoint link (portal + `patch_workflow.py`) |
| 5 | The SharePoint actions use the connection of the person who ran the wizard | Switch SharePoint actions to your own connection |
| 6 | The wizard lists standalone Azure OpenAI resources only for embeddings | Use a standalone Azure OpenAI resource |
| 7 | Files with encrypting sensitivity labels return "DRM encrypted document is not yet supported" | Keep content outside encrypting sensitivity labels |
| 8 | Natural-language vector queries need a vectorizer, which the vector profile doesn't include by default | Add a query-time vectorizer to the vector profile |
| 9 | The connection test needs an admin key or Microsoft Entra ID, not a query key | Use an admin key (test) or Microsoft Entra ID |
| 10 | With end-user credentials, the tool asks each user to sign in | Use maker-provided credentials |
| 11 | Table inputs entered as plain text aren't read as tables, so every field, including vectors, is returned | Enter table inputs as Power Fx formulas |
| 12 | The default Search Text description lets the AI add document IDs or quotes to the search text | Replace the description with `agent/search-text-description.txt` |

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
