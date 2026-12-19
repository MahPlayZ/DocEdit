using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows;
using Warqly.Core;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace Warqly;

/// <summary>
/// The desktop shell: one WPF window that hosts the document editor and gives it
/// native file dialogs, PDF export and window lifetime. Everything the editor
/// needs travels over the WebView2 message channel as small JSON messages.
/// </summary>
public class MainWindow : Window
{
    private const string VirtualHost = "warqly.local";

    /// <summary>Written inside an unpacked editor folder once every file is in place.</summary>
    private const string CompleteMarker = ".complete";
    private const string WebView2Page = "https://developer.microsoft.com/microsoft-edge/webview2/";

    private readonly WebView2 _web = new();
    private readonly string? _startupFile;
    private readonly bool _selfTest;
    private readonly string? _selfTestReport;
    private string? _editorRoot;
    private SpellChecker? _spell;
    private readonly object _spellLock = new();
    private bool _dirty;
    private bool _allowClose;
    private TaskCompletionSource<bool>? _saveRequest;

    public MainWindow(string[] args, bool selfTest = false)
    {
        _selfTest = selfTest;
        _selfTestReport = args.SkipWhile(a => a != "--selftest").Skip(1).FirstOrDefault(a => !a.StartsWith("--"));

        Title = "Warqly";
        Width = 1280;
        Height = 860;
        MinWidth = 860;
        MinHeight = 560;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        Background = System.Windows.Media.Brushes.White;

        if (selfTest)
        {
            // Runs without showing anything to the person in front of the machine.
            WindowStartupLocation = WindowStartupLocation.Manual;
            Left = -6000;
            Top = -6000;
            Width = 1100;
            Height = 800;
            ShowInTaskbar = false;
        }

        foreach (var arg in args)
        {
            if (arg.EndsWith(".docx", StringComparison.OrdinalIgnoreCase) && File.Exists(arg))
            {
                _startupFile = Path.GetFullPath(arg);
                break;
            }
        }

        Content = _web;
        Loaded += async (_, _) => await InitializeEditorAsync();
        Closing += OnClosing;
    }

    private async Task InitializeEditorAsync()
    {
        string? browserVersion = null;
        try
        {
            browserVersion = CoreWebView2Environment.GetAvailableBrowserVersionString();
        }
        catch (Exception ex)
        {
            AppLog.Write("WebView2 runtime check failed", ex);
        }

        if (string.IsNullOrWhiteSpace(browserVersion))
        {
            AppLog.Write("WebView2 runtime is not installed");
            if (!_selfTest)
            {
                ShowMissingRuntimeDialog();
            }
            Application.Current.Shutdown(2);
            return;
        }

        try
        {
            var webRoot = EnsureEditorFiles();
            _editorRoot = webRoot;
            var userData = Path.Combine(AppLog.StateFolder(), "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(null, userData);
            await _web.EnsureCoreWebView2Async(environment);

            var core = _web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsPinchZoomEnabled = false;

            core.SetVirtualHostNameToFolderMapping(
                VirtualHost, webRoot, CoreWebView2HostResourceAccessKind.Allow);
            core.WebMessageReceived += OnWebMessage;
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                OpenExternal(e.Uri);
            };
            core.NavigationCompleted += async (_, e) =>
            {
                if (!e.IsSuccess)
                {
                    AppLog.Write($"navigation failed: {e.WebErrorStatus}");
                    return;
                }
                if (_selfTest)
                {
                    await RunSelfTestAsync(browserVersion);
                }
            };

            core.Navigate($"https://{VirtualHost}/index.html?build={EditorStamp(webRoot)}");
        }
        catch (Exception ex)
        {
            AppLog.Write("editor failed to start", ex);
            if (!_selfTest)
            {
                MessageBox.Show(
                    this,
                    AppLog.Friendly(ex) + "\n\nالتفاصيل في:\n" + AppLog.LogPath,
                    "Warqly",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error);
            }
            Application.Current.Shutdown(1);
        }
    }

    /// <summary>
    /// The editor files this exe carries, unpacked once per distinct bundle.
    ///
    /// The folder is named after the CONTENT of the bundle, never the assembly version. A build
    /// that only bumped a version would otherwise keep serving the files unpacked by whichever
    /// build ran first on this machine: the window would open, the shell would be new, and every
    /// change to the page inside it would be missing.
    /// </summary>
    private static string EnsureEditorFiles()
    {
        using var resource = typeof(MainWindow).Assembly.GetManifestResourceStream("Warqly.web.zip")
            ?? throw new InvalidOperationException("the built editor files are missing from this exe");
        using var buffer = new MemoryStream();
        resource.CopyTo(buffer);
        var bundle = buffer.ToArray();
        var stamp = Convert.ToHexString(SHA256.HashData(bundle)).Substring(0, 12).ToLowerInvariant();

        var root = AppLog.StateFolder();
        var target = Path.Combine(root, "editor-" + stamp);
        var complete = Path.Combine(target, CompleteMarker);
        if (File.Exists(Path.Combine(target, "index.html")) && File.Exists(complete))
        {
            return target;
        }

        var staging = target + ".new";
        if (Directory.Exists(staging))
        {
            Directory.Delete(staging, true);
        }

        using (var archive = new ZipArchive(new MemoryStream(bundle), ZipArchiveMode.Read))
        {
            archive.ExtractToDirectory(staging);
        }

        if (Directory.Exists(target))
        {
            Directory.Delete(target, true);
        }

        Directory.Move(staging, target);
        /* The marker is written only after a whole extraction: a half-unpacked folder from a
           crash or a full disk is rebuilt on the next start instead of being trusted. */
        File.WriteAllText(Path.Combine(target, CompleteMarker), stamp);
        DropOldEditorFolders(root, target);
        return target;
    }

    /// <summary>The bundle stamp of the files the page was unpacked from, for the status bar.</summary>
    private static string EditorStamp(string editorRoot)
    {
        var name = Path.GetFileName(editorRoot);
        return name.StartsWith("editor-", StringComparison.Ordinal) ? name.Substring("editor-".Length) : name;
    }

    /// <summary>Removes folders left by earlier builds. Best effort: a locked folder stays.</summary>
    private static void DropOldEditorFolders(string root, string keep)
    {
        try
        {
            foreach (var folder in Directory.GetDirectories(root, "editor-*"))
            {
                if (string.Equals(Path.GetFullPath(folder), Path.GetFullPath(keep), StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }
                try
                {
                    Directory.Delete(folder, true);
                }
                catch (Exception ex)
                {
                    AppLog.Write("could not remove the old editor files at " + folder, ex);
                }
            }
        }
        catch (Exception ex)
        {
            AppLog.Write("could not list the editor folders", ex);
        }
    }

    private void ShowMissingRuntimeDialog()
    {
        var text =
            "Warqly محتاج مكوّن Microsoft Edge WebView2، وهو مكوّن مجاني من مايكروسوفت بيعرض صفحات الويب جوه البرنامج.\n" +
            "ويندوز 11 بيجي فيه جاهز، وويندوز 10 بيتثبت مع تحديثات Edge، لكن ممكن يكون ناقص على نسخ زي LTSC.\n\n" +
            "فيه طريقتين من مايكروسوفت:\n" +
            "• لو الجهاز متصل بالإنترنت: نزّل الـ Bootstrapper (ملف صغير) وشغّله، وهو بيكمّل التحميل بنفسه.\n" +
            "• لو مش متصل: نزّل الـ Evergreen Standalone Installer (ملف أكبر) على جهاز تاني وانقله بفلاشة وشغّله مرة واحدة.\n\n" +
            "الصفحة الرسمية فيها الاتنين، وبتحسّ بنفسها أنهي واحد يناسب جهازك:\n" +
            WebView2Page + "\n\n" +
            "تفتح الصفحة دلوقتي؟";

        var answer = MessageBox.Show(
            this, text, "Warqly — مكوّن مطلوب",
            MessageBoxButton.YesNo, MessageBoxImage.Warning);

        if (answer == MessageBoxResult.Yes)
        {
            OpenExternal(WebView2Page);
        }
    }

    private static void OpenExternal(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            AppLog.Write("could not open " + url, ex);
        }
    }

    private async void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string? id = null;
        string? type = null;
        try
        {
            using var json = JsonDocument.Parse(e.WebMessageAsJson);
            var root = json.RootElement;
            type = GetString(root, "type");
            id = GetString(root, "id");

            switch (type)
            {
                case "startup":
                    Reply(id, _startupFile is null
                        ? new Dictionary<string, object?> { ["ok"] = false }
                        : ReadDocument(_startupFile));
                    break;

                case "open":
                    Reply(id, OpenDocumentDialog());
                    break;

                case "openPath":
                    {
                        var path = GetString(root, "path");
                        Reply(id, string.IsNullOrWhiteSpace(path)
                            ? Fail("no path")
                            : ReadDocument(path));
                        break;
                    }

                case "save":
                    Reply(id, SaveDocument(
                        GetString(root, "path"),
                        GetString(root, "suggestedName"),
                        GetString(root, "dataB64")));
                    break;

                case "exportPdf":
                    Reply(id, await ExportPdfAsync(root));
                    break;

                case "saveAs":
                    Reply(id, SaveExport(
                        GetString(root, "dataB64"),
                        GetString(root, "suggestedName"),
                        GetString(root, "kind"),
                        root.TryGetProperty("media", out var mediaItems) ? mediaItems : null));
                    break;

                case "spell":
                    var spellRoot = root.Clone();
                    _ = Task.Run(() =>
                    {
                        var answer = CheckSpelling(spellRoot);
                        Dispatcher.BeginInvoke(new Action(() => Reply(id, answer)));
                    });
                    break;

                case "suggest":
                    var word = GetString(root, "word") ?? string.Empty;
                    _ = Task.Run(() =>
                    {
                        var answer = Suggest(word);
                        Dispatcher.BeginInvoke(new Action(() => Reply(id, answer)));
                    });
                    break;

                case "userdict":
                    Reply(id, UserDictionary(GetString(root, "action"), GetString(root, "language"), GetString(root, "word")));
                    break;

                case "print":
                    _web.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.Browser);
                    Reply(id, new Dictionary<string, object?> { ["ok"] = true });
                    break;

                case "saveResult":
                    _saveRequest?.TrySetResult(root.TryGetProperty("ok", out var saveOk) && saveOk.ValueKind == JsonValueKind.True);
                    _saveRequest = null;
                    break;

                case "dirty":
                    _dirty = root.TryGetProperty("value", out var dirtyValue) && dirtyValue.ValueKind == JsonValueKind.True;
                    break;

                case "title":
                    {
                        var title = GetString(root, "value");
                        Title = string.IsNullOrWhiteSpace(title) ? "Warqly" : title + " — Warqly";
                        break;
                    }

                default:
                    AppLog.Write("unknown message type: " + type);
                    break;
            }
        }
        catch (Exception ex)
        {
            AppLog.Write($"message handling failed for '{type}'", ex);
            if (id is not null)
            {
                Reply(id, Fail(AppLog.Friendly(ex)));
            }
        }
    }

    private static Dictionary<string, object?> Fail(string message) =>
        new() { ["ok"] = false, ["error"] = message };

    private static string? GetString(JsonElement root, string name)
    {
        return root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
    }

    private void Reply(string? id, Dictionary<string, object?> payload)
    {
        payload["id"] = id;
        try
        {
            _web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(payload));
        }
        catch (Exception ex)
        {
            AppLog.Write("could not answer the editor", ex);
        }
    }

    private Dictionary<string, object?> ReadDocument(string path)
    {
        var bytes = File.ReadAllBytes(path);
        RememberFile(path);
        return new Dictionary<string, object?>
        {
            ["ok"] = true,
            ["path"] = path,
            ["name"] = Path.GetFileName(path),
            ["dataB64"] = Convert.ToBase64String(bytes),
        };
    }

    private Dictionary<string, object?> OpenDocumentDialog()
    {
        try
        {
            var dialog = new Microsoft.Win32.OpenFileDialog
            {
                Title = "افتح مستند",
                Filter = "مستندات Word (*.docx)|*.docx",
                CheckFileExists = true,
            };

            if (dialog.ShowDialog(this) != true)
            {
                return new Dictionary<string, object?> { ["ok"] = false, ["canceled"] = true };
            }

            return ReadDocument(dialog.FileName);
        }
        catch (Exception ex)
        {
            AppLog.Write("open dialog failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    private Dictionary<string, object?> SaveDocument(string? path, string? suggestedName, string? dataB64)
    {
        if (string.IsNullOrEmpty(dataB64))
        {
            return Fail("no document data");
        }

        try
        {
            var target = path;
            if (string.IsNullOrEmpty(target))
            {
                var dialog = new Microsoft.Win32.SaveFileDialog
                {
                    Title = "احفظ المستند",
                    Filter = "مستندات Word (*.docx)|*.docx",
                    FileName = string.IsNullOrWhiteSpace(suggestedName) ? "document.docx" : suggestedName,
                    DefaultExt = ".docx",
                    AddExtension = true,
                };

                if (dialog.ShowDialog(this) != true)
                {
                    return new Dictionary<string, object?> { ["ok"] = false, ["canceled"] = true };
                }

                target = dialog.FileName;
            }

            var bytes = Convert.FromBase64String(dataB64);

            // Refuse to overwrite a file that another program changed while it was open here.
            _knownFiles.TryGetValue(target, out var known);
            if (File.Exists(target) && FileStamp.Changed(target, known))
            {
                {
                    var answer = MessageBox.Show(
                        this,
                        $"الملف \"{Path.GetFileName(target)}\" اتغيّر على الجهاز بعد ما فتحته (يمكن من Word أو من مزامنة).\n" +
                        "لو حفظت دلوقتي هتكتب فوق النسخة الجديدة.\n\nتحفظ فوقها؟",
                        "Warqly",
                        MessageBoxButton.YesNo,
                        MessageBoxImage.Warning,
                        MessageBoxResult.No);
                    if (answer != MessageBoxResult.Yes)
                    {
                        return new Dictionary<string, object?> { ["ok"] = false, ["canceled"] = true };
                    }
                }
            }

            AtomicFile.Write(target, bytes);
            RememberFile(target);
            _saveRequest?.TrySetResult(true);
            _saveRequest = null;

            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["path"] = target,
                ["name"] = Path.GetFileName(target),
            };
        }
        catch (Exception ex)
        {
            AppLog.Write("save failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    private readonly Dictionary<string, FileStamp?> _knownFiles = new(StringComparer.OrdinalIgnoreCase);

    private void RememberFile(string path) => _knownFiles[path] = FileStamp.Capture(path);

    /// <summary>
    /// Checks a batch of paragraphs against the dictionaries and returns the words that are
    /// not known, as offsets inside each paragraph. Runs on the shell's thread pool so typing
    /// never waits for it.
    /// </summary>
    private Dictionary<string, object?> Suggest(string word)
    {
        try
        {
            lock (_spellLock)
            {
            var folder = Path.Combine(_editorRoot ?? EnsureEditorFiles(), "dict");
            _spell ??= new SpellChecker(folder);
            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["word"] = word,
                ["suggestions"] = _spell.Suggest(word).Take(8).ToList(),
            };
            }
        }
        catch (Exception ex)
        {
            AppLog.Write("suggest failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    private Dictionary<string, object?> CheckSpelling(JsonElement root)
    {
        try
        {
            lock (_spellLock)
            {
            var folder = Path.Combine(_editorRoot ?? EnsureEditorFiles(), "dict");
            _spell ??= new SpellChecker(folder);

            var results = new List<Dictionary<string, object?>>();
            if (root.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in items.EnumerateArray())
                {
                    var key = item.TryGetProperty("key", out var k) ? k.GetString() : null;
                    var text = item.TryGetProperty("text", out var t) ? t.GetString() : null;
                    if (key is null || text is null)
                    {
                        continue;
                    }

                    var spans = new List<int[]>();
                    var words = new List<string>();
                    foreach (var (word, start, length) in _spell.Misspelled(text))
                    {
                        spans.Add(new[] { start, length });
                        words.Add(word);
                    }

                    results.Add(new Dictionary<string, object?>
                    {
                        ["key"] = key,
                        ["words"] = words,
                        ["spans"] = spans,
                    });
                }
            }

            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["arabic"] = _spell.ArabicAvailable,
                ["english"] = _spell.EnglishAvailable,
                ["results"] = results,
            };
            }
        }
        catch (Exception ex)
        {
            AppLog.Write("spell check failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    /// <summary>
    /// The words a person added to their own dictionary: list them, add one, remove one.
    /// They live in %LOCALAPPDATA%\Warqly as plain text, one word per line, per language.
    /// </summary>
    private Dictionary<string, object?> UserDictionary(string? action, string? language, string? word)
    {
        try
        {
            var folder = Path.Combine(_editorRoot ?? EnsureEditorFiles(), "dict");
            _spell ??= new SpellChecker(folder);
            var lang = string.IsNullOrWhiteSpace(language) ? "en" : language;

            if (string.Equals(action, "add", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(word))
            {
                _spell.AddUserWord(lang, word);
            }
            else if (string.Equals(action, "remove", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(word))
            {
                _spell.RemoveUserWord(lang, word);
            }

            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["language"] = lang,
                ["words"] = _spell.UserWords(lang),
                ["path"] = Path.Combine(folder, "userdict-" + lang + ".txt"),
            };
        }
        catch (Exception ex)
        {
            AppLog.Write("user dictionary failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    /// <summary>Writes Markdown or HTML, which the editor produced itself.</summary>
    private Dictionary<string, object?> SaveExport(string? dataB64, string? suggestedName, string? kind, JsonElement? media = null)
    {
        if (string.IsNullOrEmpty(dataB64))
        {
            return Fail("no content");
        }

        try
        {
            var filter = kind switch
            {
                "md" => "Markdown (*.md)|*.md",
                "html" => "HTML (*.html)|*.html",
                _ => "All files (*.*)|*.*",
            };
            var dialog = new Microsoft.Win32.SaveFileDialog
            {
                Title = "Export",
                Filter = filter,
                FileName = string.IsNullOrWhiteSpace(suggestedName) ? "export" : suggestedName,
                AddExtension = true,
            };

            if (dialog.ShowDialog(this) != true)
            {
                return new Dictionary<string, object?> { ["ok"] = false, ["canceled"] = true };
            }

            AtomicFile.Write(dialog.FileName, Convert.FromBase64String(dataB64));

            // Images travel with the export: a folder beside the file, never a dangling link.
            var written = new List<string>();
            if (media is { ValueKind: JsonValueKind.Array } files && files.GetArrayLength() > 0)
            {
                var folder = Path.Combine(
                    Path.GetDirectoryName(dialog.FileName) ?? ".",
                    Path.GetFileNameWithoutExtension(dialog.FileName) + ".files");
                Directory.CreateDirectory(folder);
                foreach (var file in files.EnumerateArray())
                {
                    var name = file.TryGetProperty("name", out var n) ? n.GetString() : null;
                    var data = file.TryGetProperty("dataB64", out var d) ? d.GetString() : null;
                    if (string.IsNullOrWhiteSpace(name) || string.IsNullOrEmpty(data))
                    {
                        continue;
                    }
                    var target = Path.Combine(folder, Path.GetFileName(name));
                    AtomicFile.Write(target, Convert.FromBase64String(data));
                    written.Add(Path.GetFileName(target));
                }
            }

            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["path"] = dialog.FileName,
                ["name"] = Path.GetFileName(dialog.FileName),
                ["media"] = written,
                ["mediaFolder"] = written.Count > 0
                    ? Path.GetFileNameWithoutExtension(dialog.FileName) + ".files"
                    : null,
            };
        }
        catch (Exception ex)
        {
            AppLog.Write("export failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    private async Task<Dictionary<string, object?>> ExportPdfAsync(JsonElement root)
    {
        try
        {
            var target = GetString(root, "path");
            if (string.IsNullOrEmpty(target))
            {
                var dialog = new Microsoft.Win32.SaveFileDialog
                {
                    Title = "صدّر PDF",
                    Filter = "PDF (*.pdf)|*.pdf",
                    FileName = GetString(root, "suggestedName") ?? "document.pdf",
                    DefaultExt = ".pdf",
                    AddExtension = true,
                };

                if (dialog.ShowDialog(this) != true)
                {
                    return new Dictionary<string, object?> { ["ok"] = false, ["canceled"] = true };
                }

                target = dialog.FileName;
            }

            var settings = _web.CoreWebView2.Environment.CreatePrintSettings();
            settings.ShouldPrintBackgrounds = true;
            settings.ShouldPrintHeaderAndFooter = false;
            settings.MarginTop = 0;
            settings.MarginBottom = 0;
            settings.MarginLeft = 0;
            settings.MarginRight = 0;
            settings.ScaleFactor = 1.0;

            var width = GetNumber(root, "pageWidthInches");
            var height = GetNumber(root, "pageHeightInches");
            if (width is > 1 && height is > 1)
            {
                settings.PageWidth = width.Value;
                settings.PageHeight = height.Value;
            }

            var printed = await _web.CoreWebView2.PrintToPdfAsync(target, settings);
            if (!printed)
            {
                return Fail("تعذّر إنشاء ملف PDF.");
            }

            return new Dictionary<string, object?>
            {
                ["ok"] = true,
                ["path"] = target,
                ["name"] = Path.GetFileName(target),
            };
        }
        catch (Exception ex)
        {
            AppLog.Write("pdf export failed", ex);
            return Fail(AppLog.Friendly(ex));
        }
    }

    private static double? GetNumber(JsonElement root, string name)
    {
        return root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            ? value.GetDouble()
            : null;
    }

    private async void OnClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (_allowClose || !_dirty || _selfTest)
        {
            return;
        }

        e.Cancel = true;

        var answer = MessageBox.Show(
            this,
            "فيه تعديلات مش متحفظة.\nتحفظ قبل ما تقفل؟",
            "Warqly",
            MessageBoxButton.YesNoCancel,
            MessageBoxImage.Warning,
            MessageBoxResult.Yes);

        if (answer == MessageBoxResult.Cancel)
        {
            return;
        }

        if (answer == MessageBoxResult.No)
        {
            _allowClose = true;
            Close();
            return;
        }

        var saved = await RequestSaveAsync();
        if (saved)
        {
            _allowClose = true;
            Close();
            return;
        }

        // Say why the window is still here instead of leaving a silent, stuck-looking app.
        MessageBox.Show(
            this,
            "المستند ما اتحفظش، فالنافذة هتفضل مفتوحة عشان التعديلات متضيعش.\n" +
            "لو مش عايز تحفظ، اقفل تاني واختار «تجاهل».",
            "Warqly",
            MessageBoxButton.OK,
            MessageBoxImage.Information);
    }

    private async Task<bool> RequestSaveAsync()
    {
        if (_web.CoreWebView2 is null)
        {
            return false;
        }

        _saveRequest = new TaskCompletionSource<bool>();
        _web.CoreWebView2.PostWebMessageAsJson(
            JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["type"] = "command",
                ["command"] = "save",
            }));

        var finished = await Task.WhenAny(_saveRequest.Task, Task.Delay(TimeSpan.FromMinutes(2)));
        return finished == _saveRequest.Task && _saveRequest.Task.Result;
    }

    /// <summary>
    /// Runs the checks that do not need a person: the shell's own environment, then the
    /// editor's in-page checks, and writes a report so a failure on his machine leaves evidence.
    /// </summary>
    private async Task RunSelfTestAsync(string? webView2Version)
    {
        var checks = new List<Dictionary<string, object?>>();
        void Check(string name, bool ok, string detail) =>
            checks.Add(new Dictionary<string, object?> { ["check"] = name, ["ok"] = ok, ["detail"] = detail });

        Check("windows version", true, Environment.OSVersion.VersionString);
        Check("64-bit process", Environment.Is64BitProcess, Environment.Is64BitProcess ? "x64" : "x86");
        Check("dotnet runtime", true, Environment.Version.ToString());
        Check("webview2 runtime", !string.IsNullOrWhiteSpace(webView2Version), webView2Version ?? "missing");
        Check("app folder", true, AppContext.BaseDirectory);

        try
        {
            var probe = Path.Combine(AppLog.StateFolder(), "write-probe.txt");
            File.WriteAllText(probe, DateTime.Now.ToString("O"));
            File.Delete(probe);
            Check("local app data writable", true, AppLog.StateFolder());
        }
        catch (Exception ex)
        {
            Check("local app data writable", false, ex.Message);
        }

        var drive = FindGoogleDriveFolder();
        Check("google drive folder", drive is not null, drive ?? "not found (optional)");

        try
        {
            var editorRoot = EnsureEditorFiles();
            Check("editor files unpacked", File.Exists(Path.Combine(editorRoot, "index.html")), editorRoot);
        }
        catch (Exception ex)
        {
            Check("editor files unpacked", false, ex.Message);
        }

        // The editor's own checks, run inside the page.
        try
        {
            await Task.Delay(2500);
            await _web.CoreWebView2.ExecuteScriptAsync(
                "window.__selftestResult=null;if(window.__qalamTest){window.__qalamTest.selfTest().then(r=>{window.__selftestResult=r;});}else{window.__selftestResult=JSON.stringify({ok:false,results:[{name:'editor test hook',ok:false,detail:'missing'}]});}");

            string? payload = null;
            for (var attempt = 0; attempt < 40; attempt++)
            {
                var raw = await _web.CoreWebView2.ExecuteScriptAsync("window.__selftestResult || ''");
                var value = JsonSerializer.Deserialize<string>(raw);
                if (!string.IsNullOrEmpty(value))
                {
                    payload = value;
                    break;
                }
                await Task.Delay(500);
            }

            if (payload is null)
            {
                Check("editor self test", false, "no answer from the editor");
            }
            else
            {
                using var parsed = JsonDocument.Parse(payload);
                if (parsed.RootElement.TryGetProperty("results", out var results))
                {
                    foreach (var item in results.EnumerateArray())
                    {
                        Check(
                            "editor: " + (item.TryGetProperty("name", out var n) ? n.GetString() : "check"),
                            item.TryGetProperty("ok", out var ok) && ok.ValueKind == JsonValueKind.True,
                            item.TryGetProperty("detail", out var d) ? d.GetString() ?? "" : "");
                    }
                }
            }
        }
        catch (Exception ex)
        {
            AppLog.Write("self test failed", ex);
            Check("editor self test", false, ex.Message);
        }

        var allOk = checks.All(c => c["ok"] is true);
        var report = new Dictionary<string, object?>
        {
            ["generated"] = DateTime.Now.ToString("O"),
            ["ok"] = allOk,
            ["exe"] = Process.GetCurrentProcess().MainModule?.FileName,
            ["checks"] = checks,
        };

        var target = _selfTestReport ?? Path.Combine(AppLog.StateFolder(), "selftest.json");
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(target))!);
            File.WriteAllText(target, JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
            AppLog.Write("self test written to " + target);
        }
        catch (Exception ex)
        {
            AppLog.Write("could not write the self test report", ex);
        }

        _allowClose = true;
        Application.Current.Shutdown(allOk ? 0 : 1);
    }

    private static string? FindGoogleDriveFolder()
    {
        try
        {
            var candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Google Drive"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "GoogleDrive"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "My Drive"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Drive"),
            };
            return candidates.FirstOrDefault(Directory.Exists);
        }
        catch
        {
            return null;
        }
    }
}
