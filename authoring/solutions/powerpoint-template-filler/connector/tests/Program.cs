using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Xml.Linq;
using Newtonsoft.Json.Linq;

public interface IScriptContext
{
    string CorrelationId { get; }
    string OperationId { get; }
    HttpRequestMessage Request { get; }
    Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken);
}

public abstract class ScriptBase
{
    public IScriptContext Context { get; set; }
    public CancellationToken CancellationToken { get; set; }
    public static StringContent CreateJsonContent(string serializedJson)
        => new StringContent(serializedJson, Encoding.UTF8, "application/json");
    public abstract Task<HttpResponseMessage> ExecuteAsync();
}

class StubContext : IScriptContext
{
    public string CorrelationId { get; set; } = "test";
    public string OperationId { get; set; }
    public HttpRequestMessage Request { get; set; }
    public Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        => throw new InvalidOperationException("Outbound network calls are forbidden in serverless mode.");
}

class Program
{
    static int _passed = 0;
    static int _failed = 0;
    static readonly XNamespace NsP = "http://schemas.openxmlformats.org/presentationml/2006/main";
    static readonly XNamespace NsA = "http://schemas.openxmlformats.org/drawingml/2006/main";
    static readonly XNamespace NsR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

    static void Assert(bool cond, string name, string detail = "")
    {
        if (cond) { _passed++; Console.WriteLine("PASS: " + name); }
        else { _failed++; Console.WriteLine("FAIL: " + name + (string.IsNullOrEmpty(detail) ? "" : " -> " + detail)); }
    }

    static async Task<(HttpStatusCode, JObject)> Call(string opId, string rawBody)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "https://pptx-template.contoso.internal/" + opId);
        if (rawBody != null) req.Content = new StringContent(rawBody, Encoding.UTF8, "application/json");
        var script = new Script { Context = new StubContext { OperationId = opId, Request = req }, CancellationToken = CancellationToken.None };
        var resp = await script.ExecuteAsync();
        var body = await resp.Content.ReadAsStringAsync();
        return (resp.StatusCode, JObject.Parse(body));
    }

    static byte[] MakeZip(params (string name, string content)[] entries)
    {
        using (var ms = new MemoryStream())
        {
            using (var z = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
            {
                foreach (var e in entries)
                {
                    using (var w = new StreamWriter(z.CreateEntry(e.name).Open(), new UTF8Encoding(false))) w.Write(e.content);
                }
            }
            return ms.ToArray();
        }
    }

    static byte[] MutateZipXml(byte[] baseZip, string entryPath, Action<XDocument> mutator)
    {
        using (var ms = new MemoryStream())
        {
            ms.Write(baseZip, 0, baseZip.Length);
            ms.Position = 0;
            using (var z = new ZipArchive(ms, ZipArchiveMode.Update, leaveOpen: true))
            {
                var entry = z.GetEntry(entryPath);
                XDocument doc;
                using (var s = entry.Open()) doc = XDocument.Load(s, LoadOptions.PreserveWhitespace);
                mutator(doc);
                entry.Delete();
                using (var w = new StreamWriter(z.CreateEntry(entryPath).Open(), new UTF8Encoding(false)))
                    doc.Save(w, SaveOptions.DisableFormatting);
            }
            return ms.ToArray();
        }
    }

    static async Task<int> Main(string[] args)
    {
        var repoRoot = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", ".."));
        var templateBytes = File.ReadAllBytes(Path.Combine(repoRoot, "assets", "BrandTemplate.pptx"));
        var templateB64 = Convert.ToBase64String(templateBytes);

        // 1. InspectTemplate core checks
        var (st1, j1) = await Call("InspectTemplate", new JObject { ["pptxBase64"] = templateB64 }.ToString());
        Assert(st1 == HttpStatusCode.OK && (int)j1["slideCount"] == 3, "InspectTemplate returns 200 and 3 slides");
        var s1Tokens = j1["slides"][0]["tokens"].Values<string>().ToList();
        var s1Shapes = j1["slides"][0]["namedShapes"].Values<string>().ToList();
        Assert(s1Tokens.Contains("Organization") && s1Tokens.Contains("Author") && s1Tokens.Contains("Date"), "InspectTemplate detects split-run Organization + Author + Date");
        Assert(s1Shapes.Contains("ppt.Title") && s1Shapes.Contains("ppt.Subtitle"), "InspectTemplate detects ppt.Title and ppt.Subtitle");
        Assert(j1["slides"][0]["notesTokens"].Values<string>().Contains("Organization"), "InspectTemplate detects speaker-note token via .rels");
        var s3Tables = (JArray)j1["slides"][2]["tables"];
        Assert(s3Tables.Count == 1 && (string)s3Tables[0]["name"] == "ppt.KeyMetricsTable" && (int)s3Tables[0]["rows"] == 3 && (int)s3Tables[0]["columns"] == 4, "InspectTemplate detects ppt.KeyMetricsTable 3x4");
        Assert(string.Join(",", s3Tables[0]["headers"].Values<string>()) == "Metric,Target,Actual,Status", "InspectTemplate returns table header column names");

        // 2. Base64-encoded OperationId (Microsoft Learn regional quirk)
        var (st2, j2) = await Call(Convert.ToBase64String(Encoding.UTF8.GetBytes("InspectTemplate")), new JObject { ["pptxBase64"] = templateB64 }.ToString());
        Assert(st2 == HttpStatusCode.OK && (int)j2["slideCount"] == 3, "Base64-encoded OperationId works");

        // 3. PopulatePresentation full run including ISO timestamp literal preservation and XML special chars
        var isoStamp = "2026-12-27T09:05:00Z";
        var popReq = new JObject
        {
            ["pptxBase64"] = templateB64,
            ["tokens"] = new JObject
            {
                ["Organization"] = "Calderbrook University & Trust",
                ["Author"] = "AI Workforce Team <Ops>",
                ["Date"] = isoStamp
            },
            ["shapes"] = new JObject
            {
                ["ppt.Title"] = "Q4 AI Workforce Review",
                ["ppt.Subtitle"] = isoStamp,
                ["ppt.ExecutiveSummary"] = "Line 1: 42% time saved.\nLine 2: Zero third-party SaaS.\nLine 3: Ready for Q1.",
                ["ppt.NonExistent"] = "ignored"
            },
            ["tables"] = new JObject
            {
                ["ppt.KeyMetricsTable"] = new JArray
                {
                    new JArray("Board Pack Prep", "4 hrs", "1.5 hrs", "Ahead", "EXTRA_DROPPED"),
                    new JArray("Grant Reviews", "20", "24", "Ahead"),
                    new JArray("Support Triage", "95%", "97%", "On track"),
                    new JArray("Active Makers", "15", "19", "Ahead")
                },
                ["ppt.MissingTable"] = new JArray { new JArray("a") }
            },
            ["notes"] = new JObject
            {
                ["3"] = "Emphasize all 4 KPI rows & Q1 targets.",
                ["99"] = "Out of range slide"
            }
        };
        var (st3, j3) = await Call("PopulatePresentation", popReq.ToString());
        Assert(st3 == HttpStatusCode.OK, "PopulatePresentation returns 200", j3.ToString());
        Assert((int)j3["shapesReplaced"] == 3 && (int)j3["tablesPopulated"] == 1 && (int)j3["notesUpdated"] == 1, "Counts match (3 shapes, 1 table, 1 note)");
        Assert(j3["unfilledTokens"].Values<string>().Contains("Period"), "unfilledTokens reports omitted Period token");
        Assert(j3["missingShapes"].Values<string>().Contains("ppt.NonExistent"), "missingShapes reports ppt.NonExistent");
        Assert(j3["missingTables"].Values<string>().Contains("ppt.MissingTable"), "missingTables reports ppt.MissingTable");
        var warns3 = j3["warnings"].Values<string>().ToList();
        Assert(warns3.Any(w => w.Contains("extra cell values")), "Warning emitted when row has excess columns", string.Join(" | ", warns3));
        Assert(warns3.Any(w => w.Contains("'99'")), "Warning emitted for out-of-range notes key 99", string.Join(" | ", warns3));

        var outBytes = Convert.FromBase64String((string)j3["pptxBase64"]);
        File.WriteAllBytes(Path.Combine(Path.GetTempPath(), "BrandTemplate-populated-test.pptx"), outBytes);

        using (var ms = new MemoryStream(outBytes))
        using (var z = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var s1Doc = XDocument.Load(z.GetEntry("ppt/slides/slide1.xml").Open());
            var kickerSp = s1Doc.Descendants(NsP + "sp").First(sp => (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name") == "Kicker");
            var kickerRuns = kickerSp.Descendants(NsA + "r").ToList();
            Assert(kickerRuns.Count == 1 && kickerRuns[0].Element(NsA + "t").Value == "Calderbrook University & Trust",
                "Split-run {{Organization}} coalesced cleanly with zero leftover fragments");

            var subSp = s1Doc.Descendants(NsP + "sp").First(sp => (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name") == "ppt.Subtitle");
            Assert(subSp.Descendants(NsA + "t").First().Value == isoStamp, "ISO timestamp preserved verbatim in shape");

            var footerSp = s1Doc.Descendants(NsP + "sp").First(sp => (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name") == "FooterMeta");
            var runs = footerSp.Descendants(NsA + "r").ToList();
            Assert(runs.Count == 2 && runs[0].Element(NsA + "t").Value == "Prepared by: " && (string)runs[0].Element(NsA + "rPr")?.Attribute("b") == "1"
                && runs[1].Element(NsA + "t").Value == "AI Workforce Team <Ops>  |  " + isoStamp && runs[1].Element(NsA + "rPr")?.Attribute("b") == null,
                "Sibling run bold/regular a:rPr preserved and ISO timestamp preserved in token");

            var s2Doc = XDocument.Load(z.GetEntry("ppt/slides/slide2.xml").Open());
            var sumSp = s2Doc.Descendants(NsP + "sp").First(sp => (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name") == "ppt.ExecutiveSummary");
            Assert(sumSp.Descendants(NsA + "p").Count() == 3, "Multi-line shape creates 3 styled paragraphs");

            var s3Doc = XDocument.Load(z.GetEntry("ppt/slides/slide3.xml").Open());
            var gf = s3Doc.Descendants(NsP + "graphicFrame").First();
            var tblRows = gf.Descendants(NsA + "tbl").First().Elements(NsA + "tr").ToList();
            Assert(tblRows.Count == 5, "Table keeps header + expands to 4 data rows (5 total)");
            var row1Fill = (string)tblRows[1].Elements(NsA + "tc").First().Element(NsA + "tcPr")?.Element(NsA + "solidFill")?.Element(NsA + "srgbClr")?.Attribute("val");
            var row2Fill = (string)tblRows[2].Elements(NsA + "tc").First().Element(NsA + "tcPr")?.Element(NsA + "solidFill")?.Element(NsA + "srgbClr")?.Attribute("val");
            Assert(row1Fill == "FFFFFF" && row2Fill == "F1F5F9", "Table preserves alternating row shading");
            long sumH = tblRows.Sum(r => (long)r.Attribute("h"));
            long frameCy = (long)gf.Element(NsP + "xfrm").Element(NsA + "ext").Attribute("cy");
            Assert(frameCy == sumH, "Graphic frame height synchronized to populated table rows", frameCy + " vs " + sumH);

            var notes3Doc = XDocument.Load(z.GetEntry("ppt/notesSlides/notesSlide3.xml").Open());
            var notes3Text = string.Concat(notes3Doc.Descendants(NsA + "t").Select(t => t.Value));
            Assert(notes3Text.Contains("Emphasize all 4 KPI rows & Q1 targets."), "Written speaker note text & XML escaping verified in notesSlide3.xml");
        }

        // 4. Cross-run split token keeps trailing run formatting intact (bold prefix + non-bold suffix)
        var mixedStyleZip = MutateZipXml(templateBytes, "ppt/slides/slide1.xml", doc =>
        {
            var sp = doc.Descendants(NsP + "sp").First(x => (string)x.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name") == "Kicker");
            var p = sp.Element(NsP + "txBody").Element(NsA + "p");
            p.Elements(NsA + "r").Remove();
            p.Add(new XElement(NsA + "r", new XElement(NsA + "rPr", new XAttribute("b", "1")), new XElement(NsA + "t", "Start {{")));
            p.Add(new XElement(NsA + "r", new XElement(NsA + "t", "Org")));
            p.Add(new XElement(NsA + "r", new XElement(NsA + "rPr", new XAttribute("i", "1")), new XElement(NsA + "t", "}} tail")));
        });
        var (stMix, jMix) = await Call("PopulatePresentation", new JObject { ["pptxBase64"] = Convert.ToBase64String(mixedStyleZip), ["tokens"] = new JObject { ["Org"] = "ACME" } }.ToString());
        Assert(stMix == HttpStatusCode.OK, "Mixed-style split token returns 200");
        using (var ms = new MemoryStream(Convert.FromBase64String((string)jMix["pptxBase64"])))
        using (var z = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var d = XDocument.Load(z.GetEntry("ppt/slides/slide1.xml").Open());
            var rs = d.Descendants(NsP + "sp").First(x => (string)x.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name") == "Kicker").Descendants(NsA + "r").ToList();
            Assert(rs.Count == 2 && rs[0].Element(NsA + "t").Value == "Start ACME" && (string)rs[0].Element(NsA + "rPr")?.Attribute("b") == "1"
                && rs[1].Element(NsA + "t").Value == " tail" && (string)rs[1].Element(NsA + "rPr")?.Attribute("i") == "1",
                "Cross-run split token preserves trailing run italic style");
        }

        // 5. Header-only 1-row table preserves header on both non-empty and empty dataRows
        var headerOnlyZip = MutateZipXml(templateBytes, "ppt/slides/slide3.xml", doc =>
        {
            foreach (var r in doc.Descendants(NsA + "tbl").First().Elements(NsA + "tr").Skip(1).ToList()) r.Remove();
        });
        var (stH1, jH1) = await Call("PopulatePresentation", new JObject
        {
            ["pptxBase64"] = Convert.ToBase64String(headerOnlyZip),
            ["tables"] = new JObject { ["ppt.KeyMetricsTable"] = new JArray { new JArray("KPI", "10", "12", "Ahead") } }
        }.ToString());
        using (var ms = new MemoryStream(Convert.FromBase64String((string)jH1["pptxBase64"])))
        using (var z = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var rows = XDocument.Load(z.GetEntry("ppt/slides/slide3.xml").Open()).Descendants(NsA + "tbl").First().Elements(NsA + "tr").ToList();
            Assert(stH1 == HttpStatusCode.OK && rows.Count == 2 && rows[0].Descendants(NsA + "t").First().Value == "Metric",
                "Header-only table preserves row 0 header and appends data row");
        }
        var (stH0, jH0) = await Call("PopulatePresentation", new JObject
        {
            ["pptxBase64"] = Convert.ToBase64String(headerOnlyZip),
            ["tables"] = new JObject { ["ppt.KeyMetricsTable"] = new JArray() }
        }.ToString());
        using (var ms = new MemoryStream(Convert.FromBase64String((string)jH0["pptxBase64"])))
        using (var z = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var rows = XDocument.Load(z.GetEntry("ppt/slides/slide3.xml").Open()).Descendants(NsA + "tbl").First().Elements(NsA + "tr").ToList();
            Assert(stH0 == HttpStatusCode.OK && rows.Count == 1 && jH0["warnings"].Values<string>().Any(w => w.Contains("0 data rows")),
                "Header-only table with empty array keeps header and emits warning");
        }

        // 6. Reordered sldIdLst maps slide 1 to original slide 3 and redirects notes["1"] to notesSlide3.xml
        var reversedZip = MutateZipXml(templateBytes, "ppt/presentation.xml", doc =>
        {
            var list = doc.Root.Element(NsP + "sldIdLst");
            var items = list.Elements(NsP + "sldId").Reverse().ToList();
            list.RemoveNodes();
            foreach (var it in items) list.Add(it);
        });
        var (stRev, jRev) = await Call("InspectTemplate", new JObject { ["pptxBase64"] = Convert.ToBase64String(reversedZip) }.ToString());
        Assert(stRev == HttpStatusCode.OK && ((JArray)jRev["slides"][0]["tables"]).Count == 1, "Reordered sldIdLst puts slide 3 table at slideNumber 1");
        var (stRevPop, jRevPop) = await Call("PopulatePresentation", new JObject
        {
            ["pptxBase64"] = Convert.ToBase64String(reversedZip),
            ["notes"] = new JObject { ["1"] = "Reordered note landed on notesSlide3" }
        }.ToString());
        using (var ms = new MemoryStream(Convert.FromBase64String((string)jRevPop["pptxBase64"])))
        using (var z = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var txt = string.Concat(XDocument.Load(z.GetEntry("ppt/notesSlides/notesSlide3.xml").Open()).Descendants(NsA + "t").Select(t => t.Value));
            Assert(stRevPop == HttpStatusCode.OK && txt.Contains("Reordered note landed on notesSlide3"), "Reordered slide notes['1'] routed via .rels to notesSlide3.xml");
        }

        // 7. Unresolved slide relationship fails closed with HTTP 400 (no silent renumbering)
        var brokenRelZip = MutateZipXml(templateBytes, "ppt/presentation.xml", doc =>
        {
            doc.Root.Element(NsP + "sldIdLst").Elements(NsP + "sldId").First().SetAttributeValue(NsR + "id", "rIdDoesNotExist");
        });
        var (stBrokenRel, _) = await Call("InspectTemplate", new JObject { ["pptxBase64"] = Convert.ToBase64String(brokenRelZip) }.ToString());
        Assert(stBrokenRel == HttpStatusCode.BadRequest, "Unresolved slide relationship fails closed with 400");

        // 8. Notes slide without body placeholder emits warning
        var bodylessNoteZip = MutateZipXml(templateBytes, "ppt/notesSlides/notesSlide3.xml", doc =>
        {
            foreach (var ph in doc.Descendants(NsP + "ph").Where(e => (string)e.Attribute("type") == "body").ToList()) ph.Remove();
        });
        var (stNoBody, jNoBody) = await Call("PopulatePresentation", new JObject
        {
            ["pptxBase64"] = Convert.ToBase64String(bodylessNoteZip),
            ["notes"] = new JObject { ["3"] = "Cannot write" }
        }.ToString());
        Assert(stNoBody == HttpStatusCode.OK && (int)jNoBody["notesUpdated"] == 0 && jNoBody["warnings"].Values<string>().Any(w => w.Contains("no body placeholder")),
            "Notes slide without body placeholder emits explicit warning");

        // 9. Boundary & hostile input checks (all fail closed with HTTP 400)
        Assert((await Call("DeleteEverything", "{}")).Item1 == HttpStatusCode.BadRequest, "Unknown operationId returns 400");
        Assert((await Call("InspectTemplate", "")).Item1 == HttpStatusCode.BadRequest, "Empty body returns 400");
        Assert((await Call("InspectTemplate", "{not-json")).Item1 == HttpStatusCode.BadRequest, "Invalid JSON returns 400");
        Assert((await Call("InspectTemplate", "{\"pptxBase64\":\"YQ==\"} {\"extra\":1}")).Item1 == HttpStatusCode.BadRequest, "Trailing JSON object rejected with 400");
        Assert((await Call("InspectTemplate", "{}")).Item1 == HttpStatusCode.BadRequest, "Missing pptxBase64 returns 400");
        Assert((await Call("InspectTemplate", "{\"pptxBase64\":[\"bad\"]}")).Item1 == HttpStatusCode.BadRequest, "Non-string pptxBase64 returns 400");
        Assert((await Call("InspectTemplate", new JObject { ["pptxBase64"] = "!!!not-base64!!!" }.ToString())).Item1 == HttpStatusCode.BadRequest, "Invalid base64 returns 400");
        Assert((await Call("InspectTemplate", new JObject { ["pptxBase64"] = Convert.ToBase64String(Encoding.UTF8.GetBytes("hello")) }.ToString())).Item1 == HttpStatusCode.BadRequest, "Non-ZIP returns 400");
        Assert((await Call("InspectTemplate", new JObject { ["pptxBase64"] = Convert.ToBase64String(MakeZip(("dummy.txt", "hi"))) }.ToString())).Item1 == HttpStatusCode.BadRequest, "ZIP without ppt/presentation.xml returns 400");
        Assert((await Call("PopulatePresentation", new JObject { ["pptxBase64"] = templateB64, ["shapes"] = new JObject { ["ppt.Title"] = null } }.ToString())).Item1 == HttpStatusCode.BadRequest, "Null shape value rejected with 400");
        Assert((await Call("PopulatePresentation", new JObject { ["pptxBase64"] = templateB64, ["tables"] = new JObject { ["ppt.KeyMetricsTable"] = new JArray { new JObject { ["Metric"] = "A" } } } }.ToString())).Item1 == HttpStatusCode.BadRequest, "Array-of-objects table rejected with 400");
        Assert((await Call("PopulatePresentation", new JObject { ["pptxBase64"] = templateB64, ["tokens"] = new JObject { ["Organization"] = "bad\u000Bchar" } }.ToString())).Item1 == HttpStatusCode.BadRequest, "Invalid XML control char U+000B rejected with 400");

        var zipBomb = MakeZip(("ppt/presentation.xml", "<p:presentation xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\">" + new string(' ', 10 * 1024 * 1024 + 512) + "</p:presentation>"));
        Assert((await Call("InspectTemplate", new JObject { ["pptxBase64"] = Convert.ToBase64String(zipBomb) }.ToString())).Item1 == HttpStatusCode.BadRequest, "XML > 10 MB rejected with 400 (InspectTemplate)");
        Assert((await Call("PopulatePresentation", new JObject { ["pptxBase64"] = Convert.ToBase64String(zipBomb) }.ToString())).Item1 == HttpStatusCode.BadRequest, "XML > 10 MB rejected with 400 (PopulatePresentation)");

        var zipXxe = MakeZip(("ppt/presentation.xml", "<?xml version=\"1.0\"?><!DOCTYPE foo [<!ENTITY xxe \"boom\">]><p:presentation xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"/>"));
        Assert((await Call("InspectTemplate", new JObject { ["pptxBase64"] = Convert.ToBase64String(zipXxe) }.ToString())).Item1 == HttpStatusCode.BadRequest, "DTD/XXE rejected with 400 (InspectTemplate)");
        Assert((await Call("PopulatePresentation", new JObject { ["pptxBase64"] = Convert.ToBase64String(zipXxe) }.ToString())).Item1 == HttpStatusCode.BadRequest, "DTD/XXE rejected with 400 (PopulatePresentation)");

        Console.WriteLine($"TOTAL: {_passed} passed, {_failed} failed.");
        return _failed == 0 ? 0 : 1;
    }
}
