using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using WeCantSpell.Hunspell;

namespace DocEdit.Core;

/// <summary>
/// Spell checking over the same Hunspell dictionaries the accuracy was measured with,
/// with no browser runtime involved: the shell reads the dictionary once and answers
/// word checks for the page.
/// </summary>
public sealed class SpellChecker : IDisposable
{
    private static readonly char[] ArabicDiacritics =
    {
        '\u0610', '\u0611', '\u0612', '\u0613', '\u0614', '\u0615', '\u0616', '\u0617', '\u0618', '\u0619', '\u061A',
        '\u064B', '\u064C', '\u064D', '\u064E', '\u064F', '\u0650', '\u0651', '\u0652', '\u0653', '\u0654', '\u0655',
        '\u0656', '\u0657', '\u0658', '\u0659', '\u065A', '\u065B', '\u065C', '\u065D', '\u065E', '\u065F',
        '\u0670', '\u06D6', '\u06D7', '\u06D8', '\u06D9', '\u06DA', '\u06DB', '\u06DC', '\u06DD', '\u06DE', '\u06DF',
        '\u06E0', '\u06E1', '\u06E2', '\u06E3', '\u06E4', '\u06E5', '\u06E6', '\u06E7', '\u06E8', '\u06E9',
        '\u06EA', '\u06EB', '\u06EC', '\u06ED', '\u0640',
    };

    private readonly WordList? _arabic;
    private readonly WordList? _english;
    private readonly Dictionary<string, bool> _cache = new(StringComparer.Ordinal);

    public bool ArabicAvailable => _arabic is not null;
    public bool EnglishAvailable => _english is not null;

    public SpellChecker(string dictionaryFolder)
    {
        _arabic = TryLoad(dictionaryFolder, "ar");
        _english = TryLoad(dictionaryFolder, "en");
    }

    private static WordList? TryLoad(string folder, string language)
    {
        try
        {
            var aff = Path.Combine(folder, language + ".aff");
            var dic = Path.Combine(folder, language + ".dic");
            if (!File.Exists(aff) || !File.Exists(dic))
            {
                return null;
            }
            return WordList.CreateFromFiles(dic, aff);
        }
        catch
        {
            return null;
        }
    }

    public static bool IsArabic(char c) => c >= '\u0621' && c <= '\u064A';

    private static string Clean(string word)
    {
        var trimmed = word.Trim('\'', '\u2019');
        if (trimmed.Length == 0)
        {
            return trimmed;
        }
        var builder = new StringBuilder(trimmed.Length);
        foreach (var c in trimmed)
        {
            if (Array.IndexOf(ArabicDiacritics, c) >= 0)
            {
                continue;
            }
            builder.Append(c);
        }
        return builder.ToString().Trim('\'', '\u2019');
    }

    /// <summary>Word spans inside one paragraph of text.</summary>
    public static IEnumerable<(string Word, int Start, int Length)> Words(string text)
    {
        if (string.IsNullOrEmpty(text))
        {
            yield break;
        }

        var index = 0;
        while (index < text.Length)
        {
            if (!IsWordChar(text[index]))
            {
                index += 1;
                continue;
            }

            var start = index;
            while (index < text.Length && IsWordChar(text[index]))
            {
                index += 1;
            }

            var raw = text.Substring(start, index - start);
            var clean = Clean(raw);
            if (clean.Length < 2)
            {
                continue;
            }
            if (!HasArabic(clean) && !HasLatin(clean))
            {
                continue;
            }
            yield return (clean, start, index - start);
        }
    }

    private static bool IsWordChar(char c) =>
        IsArabic(c) || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '\'' || c == '\u2019' ||
        c == '\u0640' || Array.IndexOf(ArabicDiacritics, c) >= 0;

    private static bool HasArabic(string s) => s.Any(IsArabic);

    private static bool HasLatin(string s) => s.Any(c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));

    public bool Correct(string word)
    {
        if (string.IsNullOrEmpty(word))
        {
            return true;
        }
        if (_cache.TryGetValue(word, out var cached))
        {
            return cached;
        }

        var dictionary = HasArabic(word) ? _arabic : _english;
        var result = true;
        if (dictionary is not null)
        {
            try
            {
                result = dictionary.Check(word);
            }
            catch
            {
                result = true;
            }
        }

        if (_cache.Count < 200_000)
        {
            _cache[word] = result;
        }
        return result;
    }

    /// <summary>Words in one paragraph that the dictionaries do not know, in reading order.</summary>
    public List<(string Word, int Start, int Length)> Misspelled(string text)
    {
        var bad = new List<(string, int, int)>();
        foreach (var (word, start, length) in Words(text))
        {
            if (!Correct(word))
            {
                bad.Add((word, start, length));
            }
        }
        return bad;
    }

    public IReadOnlyList<string> Suggest(string word, int limit = 6)
    {
        var dictionary = HasArabic(word) ? _arabic : _english;
        if (dictionary is null)
        {
            return Array.Empty<string>();
        }
        try
        {
            return dictionary.Suggest(word).Take(limit).ToArray();
        }
        catch
        {
            return Array.Empty<string>();
        }
    }

    public void Dispose()
    {
        _cache.Clear();
    }
}
