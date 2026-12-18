using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using DocEdit.Core;

// Measures the spell checker on a page of real Arabic prose plus a few English sentences,
// so the accuracy claim comes from the same code the app runs rather than from a demo.
var root = AppContext.BaseDirectory;
while (root is not null && !File.Exists(Path.Combine(root, "DocEdit.sln")))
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
return 0;
