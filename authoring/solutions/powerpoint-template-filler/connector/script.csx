using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Xml;
using System.Xml.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

public class Script : ScriptBase
{
    private static readonly XNamespace NsP = "http://schemas.openxmlformats.org/presentationml/2006/main";
    private static readonly XNamespace NsA = "http://schemas.openxmlformats.org/drawingml/2006/main";
    private static readonly XNamespace NsR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace NsRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    private static readonly Regex TokenRx = new Regex(@"\{\{([A-Za-z0-9_.-]+)\}\}", RegexOptions.Compiled);
    private const int MaxInputBytes = 25 * 1024 * 1024, MaxXmlEntryBytes = 10 * 1024 * 1024, MaxSlideCount = 200;

    public override async Task<HttpResponseMessage> ExecuteAsync()
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var opId = ResolveOperationId(this.Context.OperationId);
            if (opId != "InspectTemplate" && opId != "PopulatePresentation") return Err(HttpStatusCode.BadRequest, "Unsupported operationId: " + opId);
            if (this.Context.Request.Content == null) return Err(HttpStatusCode.BadRequest, "Request body is required.");
            var bodyStr = await this.Context.Request.Content.ReadAsStringAsync().ConfigureAwait(false);
            if (string.IsNullOrWhiteSpace(bodyStr)) return Err(HttpStatusCode.BadRequest, "Request body must be a JSON object.");

            var payload = ParseJsonObject(bodyStr);
            var b64Tok = payload["pptxBase64"];
            if (b64Tok == null || b64Tok.Type != JTokenType.String || string.IsNullOrWhiteSpace((string)b64Tok))
                return Err(HttpStatusCode.BadRequest, "pptxBase64 must be a non-empty base64 string.");

            byte[] inputBytes;
            try { inputBytes = Convert.FromBase64String((string)b64Tok); }
            catch (FormatException) { return Err(HttpStatusCode.BadRequest, "pptxBase64 is not valid base64."); }
            if (inputBytes.Length == 0 || inputBytes.Length > MaxInputBytes)
                return Err(HttpStatusCode.BadRequest, "Presentation size must be between 1 byte and 25 MB.");

            return opId == "InspectTemplate" ? HandleInspect(inputBytes, sw) : HandlePopulate(inputBytes, payload, sw);
        }
        catch (ArgumentException ex) { return Err(HttpStatusCode.BadRequest, ex.Message); }
        catch (InvalidDataException ex) { return Err(HttpStatusCode.BadRequest, "Invalid .pptx archive: " + ex.Message); }
        catch (XmlException ex) { return Err(HttpStatusCode.BadRequest, "Malformed OpenXML part: " + ex.Message); }
        catch (Exception ex) { return Err(HttpStatusCode.InternalServerError, ex.GetType().Name + ": " + ex.Message); }
    }

    private static JObject ParseJsonObject(string json)
    {
        try
        {
            using (var sr = new StringReader(json))
            using (var jr = new JsonTextReader(sr) { DateParseHandling = DateParseHandling.None })
                return JToken.Load(jr) is JObject obj && !jr.Read() ? obj : throw new ArgumentException("Request body must be a single JSON object.");
        }
        catch (JsonException) { throw new ArgumentException("Request body is not valid JSON."); }
    }

    private static string ResolveOperationId(string raw)
    {
        if (string.IsNullOrEmpty(raw) || raw == "InspectTemplate" || raw == "PopulatePresentation") return raw ?? string.Empty;
        try
        {
            var decoded = Encoding.UTF8.GetString(Convert.FromBase64String(raw));
            if (decoded == "InspectTemplate" || decoded == "PopulatePresentation") return decoded;
        }
        catch (FormatException) { }
        return raw;
    }

    private static HttpResponseMessage HandleInspect(byte[] inputBytes, Stopwatch sw)
    {
        var warnings = new List<string>();
        var slidesArr = new JArray();
        using (var ms = new MemoryStream(inputBytes, writable: false))
        using (var archive = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            var slidePaths = ResolveOrderedSlidePaths(archive);
            if (slidePaths.Count > MaxSlideCount) return Err(HttpStatusCode.BadRequest, "Presentation exceeds the 200-slide limit.");

            for (int idx = 0; idx < slidePaths.Count; idx++)
            {
                var doc = LoadXmlPart(archive, slidePaths[idx]);
                var namedShapes = new HashSet<string>(StringComparer.Ordinal);
                var tokens = new HashSet<string>(StringComparer.Ordinal);
                var tables = new JArray();
                foreach (var sp in doc.Descendants(NsP + "sp"))
                {
                    var name = (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name");
                    if (!string.IsNullOrWhiteSpace(name) && name.StartsWith("ppt.", StringComparison.Ordinal)) namedShapes.Add(name);
                }
                foreach (var para in doc.Descendants(NsA + "p")) CollectTokens(para, tokens);
                foreach (var gf in doc.Descendants(NsP + "graphicFrame"))
                {
                    var tbl = gf.Descendants(NsA + "tbl").FirstOrDefault();
                    if (tbl == null) continue;
                    var rows = tbl.Elements(NsA + "tr").ToList();
                    var hdrs = rows.Count > 0 ? new JArray(rows[0].Elements(NsA + "tc").Select(c => string.Concat(c.Descendants(NsA + "t").Select(t => t.Value)))) : new JArray();
                    tables.Add(new JObject { ["name"] = (string)gf.Element(NsP + "nvGraphicFramePr")?.Element(NsP + "cNvPr")?.Attribute("name") ?? string.Empty, ["rows"] = rows.Count, ["columns"] = rows.Count > 0 ? rows[0].Elements(NsA + "tc").Count() : 0, ["headers"] = hdrs });
                }
                var notesTokens = new HashSet<string>(StringComparer.Ordinal);
                var notesPath = ResolveNotesSlidePath(archive, slidePaths[idx]);
                if (notesPath != null && archive.GetEntry(notesPath) != null)
                    foreach (var para in LoadXmlPart(archive, notesPath).Descendants(NsA + "p")) CollectTokens(para, notesTokens);
                slidesArr.Add(new JObject
                {
                    ["slideNumber"] = idx + 1, ["namedShapes"] = new JArray(namedShapes.OrderBy(x => x, StringComparer.Ordinal)),
                    ["tokens"] = new JArray(tokens.OrderBy(x => x, StringComparer.Ordinal)), ["tables"] = tables,
                    ["notesTokens"] = new JArray(notesTokens.OrderBy(x => x, StringComparer.Ordinal))
                });
            }
        }
        if (inputBytes.Length > 15 * 1024 * 1024) warnings.Add("Template exceeds 15 MB; compress embedded images for faster flow runs.");
        sw.Stop();
        return JsonResp(HttpStatusCode.OK, new JObject
        {
            ["slideCount"] = slidesArr.Count, ["sizeBytes"] = inputBytes.Length,
            ["slides"] = slidesArr, ["warnings"] = new JArray(warnings), ["elapsedMs"] = (int)sw.ElapsedMilliseconds
        });
    }

    private static HttpResponseMessage HandlePopulate(byte[] inputBytes, JObject payload, Stopwatch sw)
    {
        var tokens = ReadStringMap(payload["tokens"], "tokens");
        var shapes = ReadStringMap(payload["shapes"], "shapes");
        var notes = ReadStringMap(payload["notes"], "notes");
        var tables = ReadTableMap(payload["tables"]);
        var matchedShapes = new HashSet<string>(StringComparer.Ordinal);
        var matchedTables = new HashSet<string>(StringComparer.Ordinal);
        var appliedNotes = new HashSet<string>(StringComparer.Ordinal);
        var unfilledTokens = new HashSet<string>(StringComparer.Ordinal);
        var warnings = new List<string>();
        int tokensReplaced = 0, shapesReplaced = 0, tablesPopulated = 0, notesUpdated = 0, slideCount = 0;

        byte[] outputBytes;
        using (var ms = new MemoryStream())
        {
            ms.Write(inputBytes, 0, inputBytes.Length);
            ms.Position = 0;
            using (var archive = new ZipArchive(ms, ZipArchiveMode.Update, leaveOpen: true))
            {
                var slidePaths = ResolveOrderedSlidePaths(archive);
                slideCount = slidePaths.Count;
                if (slideCount > MaxSlideCount) return Err(HttpStatusCode.BadRequest, "Presentation exceeds the 200-slide limit.");

                for (int idx = 0; idx < slideCount; idx++)
                {
                    var slidePath = slidePaths[idx];
                    var slideKey = (idx + 1).ToString();
                    var doc = LoadXmlPart(archive, slidePath);
                    bool modified = false;

                    if (shapes.Count > 0)
                        foreach (var sp in doc.Descendants(NsP + "sp"))
                        {
                            var name = (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "cNvPr")?.Attribute("name");
                            if (name == null || !shapes.TryGetValue(name, out var newText)) continue;
                            var txBody = sp.Element(NsP + "txBody");
                            if (txBody != null && ReplaceTextBody(txBody, newText)) { matchedShapes.Add(name); shapesReplaced++; modified = true; }
                        }

                    if (tables.Count > 0)
                        foreach (var gf in doc.Descendants(NsP + "graphicFrame"))
                        {
                            var name = (string)gf.Element(NsP + "nvGraphicFramePr")?.Element(NsP + "cNvPr")?.Attribute("name");
                            if (name == null || !tables.TryGetValue(name, out var rowsData)) continue;
                            var tbl = gf.Descendants(NsA + "tbl").FirstOrDefault();
                            if (tbl != null && PopulateTable(gf, tbl, name, rowsData, warnings)) { matchedTables.Add(name); tablesPopulated++; modified = true; }
                        }

                    int sToks = ApplyTokensToDoc(doc, tokens, unfilledTokens);
                    if (sToks > 0) { tokensReplaced += sToks; modified = true; }
                    if (modified) SaveXmlPart(archive, slidePath, doc);

                    var notesPath = ResolveNotesSlidePath(archive, slidePath);
                    bool wantNote = notes.TryGetValue(slideKey, out var noteText);
                    if (notesPath != null && archive.GetEntry(notesPath) != null)
                    {
                        var notesDoc = LoadXmlPart(archive, notesPath);
                        bool notesMod = false;
                        if (wantNote) { appliedNotes.Add(slideKey); if (ReplaceNotesBody(notesDoc, noteText)) { notesUpdated++; notesMod = true; } else warnings.Add("Slide " + slideKey + " notes part has no body placeholder."); }
                        int nToks = ApplyTokensToDoc(notesDoc, tokens, unfilledTokens);
                        if (nToks > 0) { tokensReplaced += nToks; notesMod = true; }
                        if (notesMod) SaveXmlPart(archive, notesPath, notesDoc);
                    }
                    else if (wantNote) { appliedNotes.Add(slideKey); warnings.Add("Slide " + slideKey + " has no existing notes slide in the template."); }
                }
            }
            outputBytes = ms.ToArray();
        }
        foreach (var k in notes.Keys.OrderBy(x => x, StringComparer.Ordinal))
            if (!appliedNotes.Contains(k)) warnings.Add("Notes key '" + k + "' does not match slides 1.." + slideCount + ".");
        sw.Stop();
        return JsonResp(HttpStatusCode.OK, new JObject
        {
            ["pptxBase64"] = Convert.ToBase64String(outputBytes), ["inputBytes"] = inputBytes.Length, ["outputBytes"] = outputBytes.Length,
            ["tokensReplaced"] = tokensReplaced, ["shapesReplaced"] = shapesReplaced, ["tablesPopulated"] = tablesPopulated, ["notesUpdated"] = notesUpdated,
            ["unfilledTokens"] = new JArray(unfilledTokens.OrderBy(x => x, StringComparer.Ordinal)),
            ["missingShapes"] = new JArray(shapes.Keys.Where(k => !matchedShapes.Contains(k)).OrderBy(x => x, StringComparer.Ordinal)),
            ["missingTables"] = new JArray(tables.Keys.Where(k => !matchedTables.Contains(k)).OrderBy(x => x, StringComparer.Ordinal)),
            ["warnings"] = new JArray(warnings), ["elapsedMs"] = (int)sw.ElapsedMilliseconds
        });
    }

    private static int ApplyTokensToDoc(XDocument doc, Dictionary<string, string> tokens, HashSet<string> unfilled)
    {
        int total = 0;
        foreach (var para in doc.Descendants(NsA + "p")) { if (tokens.Count > 0) total += ReplaceTokensInParagraph(para, tokens); CollectTokens(para, unfilled); }
        return total;
    }

    private static List<string> ResolveOrderedSlidePaths(ZipArchive archive)
    {
        if (archive.GetEntry("ppt/presentation.xml") == null) throw new InvalidDataException("Missing ppt/presentation.xml.");
        var presDoc = LoadXmlPart(archive, "ppt/presentation.xml");
        var relsMap = new Dictionary<string, string>(StringComparer.Ordinal);
        if (archive.GetEntry("ppt/_rels/presentation.xml.rels") != null)
            foreach (var rel in LoadXmlPart(archive, "ppt/_rels/presentation.xml.rels").Descendants(NsRel + "Relationship"))
            {
                var id = (string)rel.Attribute("Id"); var tgt = (string)rel.Attribute("Target");
                var type = (string)rel.Attribute("Type") ?? string.Empty;
                if (!string.IsNullOrEmpty(id) && !string.IsNullOrEmpty(tgt) && type.EndsWith("/slide", StringComparison.OrdinalIgnoreCase)) relsMap[id] = tgt;
            }
        var ordered = new List<string>();
        var sldIdLst = presDoc.Root?.Element(NsP + "sldIdLst");
        if (sldIdLst == null) return ordered;
        foreach (var sldId in sldIdLst.Elements(NsP + "sldId"))
        {
            var rId = (string)sldId.Attribute(NsR + "id");
            if (rId == null || !relsMap.TryGetValue(rId, out var target)) throw new InvalidDataException("Unresolved slide relationship: " + (rId ?? "(missing)"));
            var full = NormalizeZipPath("ppt/", target);
            if (archive.GetEntry(full) == null) throw new InvalidDataException("Missing slide part: " + full);
            ordered.Add(full);
        }
        return ordered;
    }

    private static string ResolveNotesSlidePath(ZipArchive archive, string slidePath)
    {
        var slash = slidePath.LastIndexOf('/');
        var dir = slidePath.Substring(0, slash + 1);
        var relsPath = dir + "_rels/" + slidePath.Substring(slash + 1) + ".rels";
        if (archive.GetEntry(relsPath) == null) return null;
        foreach (var rel in LoadXmlPart(archive, relsPath).Descendants(NsRel + "Relationship"))
        {
            var type = (string)rel.Attribute("Type") ?? string.Empty;
            var target = (string)rel.Attribute("Target");
            if (type.EndsWith("/notesSlide", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(target)) return NormalizeZipPath(dir, target);
        }
        return null;
    }

    private static string NormalizeZipPath(string baseDir, string target)
    {
        var clean = target.Replace('\\', '/');
        if (clean.StartsWith("/", StringComparison.Ordinal)) return clean.TrimStart('/');
        var stack = new List<string>();
        foreach (var p in (baseDir + clean).Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries))
        {
            if (p == ".") continue;
            if (p == ".." && stack.Count > 0) stack.RemoveAt(stack.Count - 1);
            else if (p != "..") stack.Add(p);
        }
        return string.Join("/", stack);
    }

    private static XDocument LoadXmlPart(ZipArchive archive, string path)
    {
        var entry = archive.GetEntry(path);
        if (entry == null) throw new InvalidDataException("Missing archive part: " + path);
        using (var s = entry.Open())
        using (var ms = new MemoryStream())
        {
            var buf = new byte[8192];
            int total = 0, read;
            while ((read = s.Read(buf, 0, buf.Length)) > 0)
            {
                total += read;
                if (total > MaxXmlEntryBytes) throw new InvalidDataException("XML part exceeds 10 MB safety cap: " + path);
                ms.Write(buf, 0, read);
            }
            ms.Position = 0;
            using (var reader = XmlReader.Create(ms, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null }))
                return XDocument.Load(reader, LoadOptions.PreserveWhitespace);
        }
    }

    private static void SaveXmlPart(ZipArchive archive, string path, XDocument doc)
    {
        archive.GetEntry(path)?.Delete();
        using (var s = archive.CreateEntry(path, CompressionLevel.Optimal).Open())
        using (var writer = new StreamWriter(s, new UTF8Encoding(false))) doc.Save(writer, SaveOptions.DisableFormatting);
    }

    private static bool ReplaceTextBody(XElement txBody, string newText)
    {
        var firstPara = txBody.Elements(NsA + "p").FirstOrDefault();
        if (firstPara == null) return false;
        var pPr = firstPara.Element(NsA + "pPr");
        var rPr = firstPara.Elements(NsA + "r").FirstOrDefault()?.Element(NsA + "rPr");
        foreach (var p in txBody.Elements(NsA + "p").ToList()) p.Remove();
        foreach (var line in (newText ?? string.Empty).Replace("\r\n", "\n").Split('\n'))
        {
            var run = new XElement(NsA + "r");
            if (rPr != null) run.Add(new XElement(rPr));
            run.Add(new XElement(NsA + "t", line));
            var p = new XElement(NsA + "p");
            if (pPr != null) p.Add(new XElement(pPr));
            p.Add(run);
            txBody.Add(p);
        }
        return true;
    }

    private static bool ReplaceNotesBody(XDocument notesDoc, string newText)
    {
        foreach (var sp in notesDoc.Descendants(NsP + "sp"))
        {
            var phType = (string)sp.Element(NsP + "nvSpPr")?.Element(NsP + "nvPr")?.Element(NsP + "ph")?.Attribute("type");
            var txBody = string.Equals(phType, "body", StringComparison.OrdinalIgnoreCase) ? sp.Element(NsP + "txBody") : null;
            if (txBody != null) return ReplaceTextBody(txBody, newText);
        }
        return false;
    }

    private static bool PopulateTable(XElement gf, XElement tbl, string tableName, List<List<string>> dataRows, List<string> warnings)
    {
        var existingRows = tbl.Elements(NsA + "tr").ToList();
        if (existingRows.Count == 0) return false;
        var templateRows = existingRows.Count > 1 ? existingRows.Skip(1).Select(r => new XElement(r)).ToList() : new List<XElement> { new XElement(existingRows[0]) };
        for (int i = 1; i < existingRows.Count; i++) existingRows[i].Remove();
        if (dataRows.Count == 0) warnings.Add("Table '" + tableName + "' received 0 data rows; header row preserved.");
        bool warnedCols = false, warnedCell = false;
        for (int rIdx = 0; rIdx < dataRows.Count; rIdx++)
        {
            var rowValues = dataRows[rIdx];
            var rowEl = new XElement(templateRows[rIdx % templateRows.Count]);
            var cells = rowEl.Elements(NsA + "tc").ToList();
            if (rowValues.Count > cells.Count && !warnedCols) { warnings.Add("Table '" + tableName + "' has " + cells.Count + " columns; extra cell values were truncated."); warnedCols = true; }
            for (int c = 0; c < cells.Count; c++)
            {
                var txBody = cells[c].Element(NsA + "txBody");
                if (txBody != null && ReplaceTextBody(txBody, c < rowValues.Count ? rowValues[c] : string.Empty)) continue;
                if (c < rowValues.Count && !warnedCell) { warnings.Add("Table '" + tableName + "' contains a cell without a writable text body."); warnedCell = true; }
            }
            tbl.Add(rowEl);
        }
        long totalCy = 0;
        foreach (var r in tbl.Elements(NsA + "tr")) if (long.TryParse((string)r.Attribute("h"), out var rh) && rh > 0) totalCy += rh;
        var ext = gf.Element(NsP + "xfrm")?.Element(NsA + "ext");
        if (totalCy > 0 && ext != null) ext.SetAttributeValue("cy", totalCy);
        return true;
    }

    private static void CollectTokens(XElement para, HashSet<string> target)
    {
        var full = string.Concat(para.Elements(NsA + "r").Select(r => r.Element(NsA + "t")?.Value ?? string.Empty));
        if (full.Contains("{{")) foreach (Match m in TokenRx.Matches(full)) target.Add(m.Groups[1].Value);
    }

    private static int ReplaceTokensInParagraph(XElement para, Dictionary<string, string> tokens)
    {
        var runs = para.Elements(NsA + "r").ToList();
        if (runs.Count == 0) return 0;
        var texts = runs.Select(r => r.Element(NsA + "t")?.Value ?? string.Empty).ToList();
        var full = string.Concat(texts);
        if (!full.Contains("{{")) return 0;
        var matches = TokenRx.Matches(full).Cast<Match>().Where(m => tokens.ContainsKey(m.Groups[1].Value)).ToList();
        if (matches.Count == 0) return 0;

        var starts = new int[runs.Count];
        var consumed = new bool[runs.Count];
        for (int i = 0, pos = 0; i < runs.Count; i++) { starts[i] = pos; pos += texts[i].Length; }

        for (int mIdx = matches.Count - 1; mIdx >= 0; mIdx--)
        {
            var m = matches[mIdx];
            int mStart = m.Index, mEnd = m.Index + m.Length, first = -1, last = -1;
            for (int i = 0; i < runs.Count; i++)
                if (texts[i].Length > 0 && starts[i] < mEnd && starts[i] + texts[i].Length > mStart) { if (first == -1) first = i; last = i; }
            if (first == -1) continue;
            var rep = tokens[m.Groups[1].Value];
            var prefix = texts[first].Substring(0, mStart - starts[first]);
            var suffix = texts[last].Substring(mEnd - starts[last]);
            if (first == last) texts[first] = prefix + rep + suffix;
            else { texts[first] = prefix + rep; for (int i = first + 1; i < last; i++) { texts[i] = string.Empty; consumed[i] = true; } texts[last] = suffix; if (suffix.Length == 0) consumed[last] = true; }
        }
        for (int i = 0; i < runs.Count; i++)
        {
            if (consumed[i] && i > 0) { runs[i].Remove(); continue; }
            var t = runs[i].Element(NsA + "t") ?? new XElement(NsA + "t");
            if (t.Parent == null) runs[i].Add(t);
            t.Value = texts[i];
        }
        return matches.Count;
    }

    private static string RequireXmlString(JToken tok, string fieldPath)
    {
        if (tok == null || tok.Type != JTokenType.String) throw new ArgumentException("Field '" + fieldPath + "' must be a string.");
        var s = (string)tok;
        for (int i = 0; i < s.Length; i++)
        {
            if (char.IsHighSurrogate(s[i]) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) { i++; continue; }
            if (!XmlConvert.IsXmlChar(s[i])) throw new ArgumentException("Field '" + fieldPath + "' contains an invalid XML character.");
        }
        return s;
    }

    private static Dictionary<string, string> ReadStringMap(JToken token, string mapName)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        if (token == null || token.Type == JTokenType.Null) return map;
        if (!(token is JObject obj)) throw new ArgumentException("Field '" + mapName + "' must be a JSON object.");
        foreach (var p in obj.Properties()) map[p.Name] = RequireXmlString(p.Value, mapName + "." + p.Name);
        return map;
    }

    private static Dictionary<string, List<List<string>>> ReadTableMap(JToken token)
    {
        var map = new Dictionary<string, List<List<string>>>(StringComparer.Ordinal);
        if (token == null || token.Type == JTokenType.Null) return map;
        if (!(token is JObject obj)) throw new ArgumentException("Field 'tables' must be a JSON object.");
        foreach (var p in obj.Properties())
        {
            if (!(p.Value is JArray rowsArr)) throw new ArgumentException("Table '" + p.Name + "' must be a 2D array of strings.");
            var rows = new List<List<string>>();
            for (int r = 0; r < rowsArr.Count; r++)
            {
                if (!(rowsArr[r] is JArray rowArr)) throw new ArgumentException("Table '" + p.Name + "' row " + r + " must be an array of strings.");
                rows.Add(rowArr.Select((c, ci) => RequireXmlString(c, "tables." + p.Name + "[" + r + "][" + ci + "]")).ToList());
            }
            map[p.Name] = rows;
        }
        return map;
    }

    private static HttpResponseMessage JsonResp(HttpStatusCode code, JObject body) => new HttpResponseMessage(code) { Content = CreateJsonContent(body.ToString(Newtonsoft.Json.Formatting.None)) };
    private static HttpResponseMessage Err(HttpStatusCode code, string message) => JsonResp(code, new JObject { ["error"] = message });
}
