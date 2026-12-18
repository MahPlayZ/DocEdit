using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using Warqly.Core;

// Measures the spell checker on a page of real Arabic prose plus a few English sentences,
// so the accuracy claim comes from the same code the app runs rather than from a demo.
var root = AppContext.BaseDirectory;
while (root is not null && !File.Exists(Path.Combine(root, "Warqly.sln")))
{
    root = Path.GetDirectoryName(root.TrimEnd(Path.DirectorySeparatorChar));
}
if (root is null)
{
    Console.WriteLine("could not find the repository root");
    return 1;
}

var dictFolder = Path.Combine(root, "web", "public", "dict");
var pagePath = Path.Combine(root, "test", "fixtures", "ar-page.txt");
var page = File.ReadAllText(pagePath);

var started = Stopwatch.StartNew();
using var checker = new SpellChecker(dictFolder);
var loadMs = started.ElapsedMilliseconds;
Console.WriteLine($"dictionaries: arabic={checker.ArabicAvailable} english={checker.EnglishAvailable} load={loadMs}ms");

void Report(string label, string text)
{
    var tokens = SpellChecker.Words(text).ToList();
    var bad = checker.Misspelled(text);
    var rate = tokens.Count == 0 ? 0 : 100.0 * bad.Count / tokens.Count;
    Console.WriteLine($"{label}: {tokens.Count} words, {bad.Count} flagged ({rate:F2}%)");
    foreach (var group in bad.GroupBy(b => b.Word).OrderByDescending(g => g.Count()).Take(30))
    {
        Console.WriteLine($"    {group.Key} x{group.Count()}");
    }
}

Report("arabic page", page);

// Words the dictionary must accept, and one it must reject.
var known = new[]
{
    "كتاب", "الكتاب", "القرآن", "الصلاة", "المسلمين", "اللغة", "العربية", "وبالعديد", "للطلاب",
    "paragraph", "spelling", "document",
};
var wrong = new[] { "كككك", "paragraf", "mistkae" };
Console.WriteLine("known words rejected: " + string.Join(", ", known.Where(w => !checker.Correct(w))));
Console.WriteLine("nonsense accepted: " + string.Join(", ", wrong.Where(checker.Correct)));
Console.WriteLine("suggestions for كككك: " + string.Join(", ", checker.Suggest("كككك")));
Console.WriteLine("suggestions for paragraf: " + string.Join(", ", checker.Suggest("paragraf")));

// --- regression: a save must never leave a half-written document, and must notice a file
// that changed underneath it (audit findings 1 and 6).
var failures = 0;
void Check(string name, bool ok, string detail = "")
{
    Console.WriteLine((ok ? "PASS " : "FAIL ") + name + (detail.Length > 0 ? " - " + detail : ""));
    if (!ok)
    {
        failures += 1;
    }
}

// --- regression: the person's own words, added and removed, survive a restart.
var first = new SpellChecker(dictFolder);
var arabicName = "بلومبيرغ";
var englishName = "Warqly";
Check("a name is unknown before it is added", !first.Correct(arabicName));
first.AddUserWord("ar", arabicName);
first.AddUserWord("en", englishName);
Check("an added Arabic word is accepted", first.Correct(arabicName));
Check("an added English word is accepted", first.Correct(englishName));
Check("the added words are listed", first.UserWords("ar").Contains(arabicName) && first.UserWords("en").Contains(englishName));

var second = new SpellChecker(dictFolder);
Check("the added words survive a restart", second.Correct(arabicName) && second.Correct(englishName));
second.RemoveUserWord("ar", arabicName);
Check("a removed word is flagged again", !second.Correct(arabicName));
Check("removing one language leaves the other", second.Correct(englishName));
second.RemoveUserWord("en", englishName);

var work = Path.Combine(Path.GetTempPath(), "warqly-test-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(work);
var target = Path.Combine(work, "doc.docx");
File.WriteAllBytes(target, new byte[] { 1, 2, 3 });
AtomicFile.Write(target, new byte[] { 4, 5, 6, 7 });
Check("atomic save writes the new bytes", File.ReadAllBytes(target).SequenceEqual(new byte[] { 4, 5, 6, 7 }));
Check("atomic save keeps the previous version as .bak",
    File.Exists(target + ".bak") && File.ReadAllBytes(target + ".bak").SequenceEqual(new byte[] { 1, 2, 3 }));
Check("atomic save leaves no temporary file", !Directory.GetFiles(work, "*.saving").Any());

AtomicFile.Write(target, new byte[] { 9, 9 });
Check("second save rolls .bak to the previous version",
    File.ReadAllBytes(target + ".bak").SequenceEqual(new byte[] { 4, 5, 6, 7 }));

var stamp = FileStamp.Capture(target);
Check("an untouched file is not reported as changed", !FileStamp.Changed(target, stamp));
File.AppendAllText(target, "changed elsewhere");
Check("a file changed on disk is reported as changed", FileStamp.Changed(target, stamp));

var fresh = Path.Combine(work, "new.docx");
AtomicFile.Write(fresh, new byte[] { 7 });
Check("a new file is written without a backup", File.Exists(fresh) && !File.Exists(fresh + ".bak"));

Directory.Delete(work, true);
Console.WriteLine(failures == 0 ? "all checks passed" : failures + " checks failed");
return failures == 0 ? 0 : 1;
