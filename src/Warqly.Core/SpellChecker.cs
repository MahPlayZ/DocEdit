using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using WeCantSpell.Hunspell;

namespace Warqly.Core;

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
    private readonly Dictionary<string, HashSet<string>> _userWords = new(StringComparer.OrdinalIgnoreCase);
    private readonly string _userWordFolder;

    public bool ArabicAvailable => _arabic is not null;
    public bool EnglishAvailable => _english is not null;

    public SpellChecker(string dictionaryFolder)
    {
        _arabic = TryLoad(dictionaryFolder, "ar");
        _english = TryLoad(dictionaryFolder, "en");
        _userWordFolder = dictionaryFolder;
        foreach (var language in new[] { "ar", "en" })
        {
            _userWords[language] = LoadUserWords(language);
        }
    }

    private string UserWordPath(string language) =>
        Path.Combine(_userWordFolder, "userdict-" + language + ".txt");

    private HashSet<string> LoadUserWords(string language)
    {
        var words = new HashSet<string>(StringComparer.Ordinal);
        try
        {
            var path = UserWordPath(language);
            if (File.Exists(path))
            {
                foreach (var line in File.ReadAllLines(path))
                {
                    var word = line.Trim();
                    if (word.Length > 0 && !word.StartsWith('#'))
                    {
                        words.Add(word);
                    }
                }
            }
        }
        catch
        {
            // an unreadable user list must not stop checking
        }
        return words;
    }

    public IReadOnlyList<string> UserWords(string language) =>
        _userWords.TryGetValue(language, out var words) ? words.OrderBy(w => w, StringComparer.Ordinal).ToList() : new List<string>();

    public bool AddUserWord(string language, string word)
    {
        if (string.IsNullOrWhiteSpace(word) || !_userWords.TryGetValue(language, out var words))
        {
            return false;
        }
        if (!words.Add(word.Trim()))
        {
            return true;
        }
        _cache.Clear();
        return SaveUserWords(language);
    }

    public bool RemoveUserWord(string language, string word)
    {
        if (!_userWords.TryGetValue(language, out var words) || !words.Remove(word.Trim()))
        {
            return false;
        }
        _cache.Clear();
        return SaveUserWords(language);
    }

    private bool SaveUserWords(string language)
    {
        try
        {
            Directory.CreateDirectory(_userWordFolder);
            File.WriteAllLines(UserWordPath(language), _userWords[language].OrderBy(w => w, StringComparer.Ordinal));
            return true;
        }
        catch
        {
            return false;
        }
    }

    public static string LanguageOf(string word) => HasArabic(word) ? "ar" : "en";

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

        var language = HasArabic(word) ? "ar" : "en";
        if (_userWords.TryGetValue(language, out var mine) && mine.Contains(word))
        {
            _cache[word] = true;
            return true;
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
