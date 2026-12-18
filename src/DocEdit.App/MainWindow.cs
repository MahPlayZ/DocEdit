using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace DocEdit;

/// <summary>
/// The desktop shell: one WPF window that hosts the document editor and gives it
/// native file dialogs, PDF export and window lifetime. Everything the editor
/// needs travels over the WebView2 message channel as small JSON messages.
/// </summary>
public class MainWindow : Window
{
    private const string VirtualHost = "docedit.local";
    private const string RuntimeDownloadUrl = "https://go.microsoft.com/fwlink/p/?LinkId=2124701";

    private readonly WebView2 _web = new();
    private readonly string? _startupFile;
    private bool _dirty;
    private bool _allowClose;
    private TaskCompletionSource<bool>? _saveRequest;

    public MainWindow(string[] args)
    {
        Title = "DocEdit";
        Width = 1280;
        Height = 860;
        MinWidth = 860;
        MinHeight = 560;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        Background = System.Windows.Media.Brushes.White;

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

    private static string StateFolder()
    {
        var dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "DocEdit");
        Directory.CreateDirectory(dir);
        return dir;
    }

    private static void Log(string message)
    {
        try
        {
            File.AppendAllText(
                Path.Combine(StateFolder(), "log.txt"),
                $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {message}{Environment.NewLine}");
        }
        catch
        {
            // logging must never take the app down
        }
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
            Log("WebView2 runtime check failed: " + ex.Message);
        }

        if (string.IsNullOrWhiteSpace(browserVersion))
        {
            ShowMissingRuntimeDialog();
            Application.Current.Shutdown();
            return;
        }

        try
        {
            var webRoot = EnsureEditorFiles();
            var userData = Path.Combine(StateFolder(), "WebView2");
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

            core.Navigate($"https://{VirtualHost}/index.html");
        }
        catch (Exception ex)
        {
            Log("Editor failed to start: " + ex);
            MessageBox.Show(
                this,
                "تعذّر تشغيل المحرر.\n\n" + ex.Message +
                "\n\nالتفاصيل محفوظة في:\n" + Path.Combine(StateFolder(), "log.txt"),
                "DocEdit",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Application.Current.Shutdown();
        }
    }

    private static string EnsureEditorFiles()
    {
        var version = typeof(MainWindow).Assembly.GetName().Version?.ToString() ?? "1.0.0.0";
        var root = StateFolder();
        var target = Path.Combine(root, "editor-" + version);
        var index = Path.Combine(target, "index.html");
        if (File.Exists(index))
        {
            return target;
        }

        var staging = target + ".new";
        if (Directory.Exists(staging))
        {
            Directory.Delete(staging, true);
        }

        using var resource = typeof(MainWindow).Assembly.GetManifestResourceStream("DocEdit.web.zip")
            ?? throw new InvalidOperationException("the built editor files are missing from this exe");
        using var archive = new ZipArchive(resource, ZipArchiveMode.Read);
        archive.ExtractToDirectory(staging);

        if (Directory.Exists(target))
        {
            Directory.Delete(target, true);
        }

        Directory.Move(staging, target);
        return target;
    }

    private void ShowMissingRuntimeDialog()
    {
        var text =
            "DocEdit محتاج مكوّن Microsoft Edge WebView2، وهو مكوّن مجاني من مايكروسوفت.\n" +
            "ويندوز 11 بيجي فيه جاهز، لكن Windows 10 LTSC غالباً مش فيه.\n\n" +
            "تفتح صفحة التنزيل دلوقتي؟\n" +
            "لو الجهاز مش متصل بالإنترنت: نزّل الملف على جهاز تاني واسمه\n" +
            "MicrosoftEdgeWebView2RuntimeInstallerX64.exe\n" +
            "(حجمه حوالي 281 ميجا) وانقله بفلاشة وشغّله مرة واحدة.";

        var answer = MessageBox.Show(
            this, text, "DocEdit — مكوّن مطلوب",
            MessageBoxButton.YesNo, MessageBoxImage.Warning);

        if (answer == MessageBoxResult.Yes)
        {
            OpenExternal(RuntimeDownloadUrl);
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
            Log("could not open " + url + ": " + ex.Message);
        }
    }

    private async void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string? id = null;
        try
        {
            using var json = JsonDocument.Parse(e.WebMessageAsJson);
            var root = json.RootElement;
            var type = GetString(root, "type");
            id = GetString(root, "id");

            switch (type)
            {
                case "startup":
                    if (_startupFile is null)
                    {
                        Reply(id, new Dictionary<string, object?> { ["ok"] = false });
                    }
                    else
                    {
                        Reply(id, ReadDocument(_startupFile));
                    }
                    break;

                case "open":
                    Reply(id, OpenDocumentDialog());
                    break;

                case "openPath":
                    {
                        var path = GetString(root, "path");
                        Reply(id, path is null
                            ? new Dictionary<string, object?> { ["ok"] = false, ["error"] = "no path" }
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
                        Title = string.IsNullOrWhiteSpace(title) ? "DocEdit" : title + " — DocEdit";
                        break;
                    }

                default:
                    Log("unknown message type: " + type);
                    break;
            }
        }
        catch (Exception ex)
        {
            Log("message handling failed: " + ex);
            if (id is not null)
            {
                Reply(id, new Dictionary<string, object?> { ["ok"] = false, ["error"] = ex.Message });
            }
        }
    }

    private static string? GetString(JsonElement root, string name)
    {
        return root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;
    }

    private void Reply(string? id, Dictionary<string, object?> payload)
    {
        payload["id"] = id;
        var json = JsonSerializer.Serialize(payload);
        if (_web.CoreWebView2 is not null)
        {
            _web.CoreWebView2.PostWebMessageAsJson(json);
        }
    }

    private Dictionary<string, object?> ReadDocument(string path)
    {
        var bytes = File.ReadAllBytes(path);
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
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = "افتح مستند",
            Filter = "مستندات Word (*.docx)|*.docx",
            CheckFileExists = true,
        };

        if (dialog.ShowDialog(this) != true)
        {
            return new Dictionary<string, object?> { ["ok"] = false };
        }

        return ReadDocument(dialog.FileName);
    }

    private Dictionary<string, object?> SaveDocument(string? path, string? suggestedName, string? dataB64)
    {
        if (string.IsNullOrEmpty(dataB64))
        {
            return new Dictionary<string, object?> { ["ok"] = false, ["error"] = "no document data" };
        }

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

        File.WriteAllBytes(target, Convert.FromBase64String(dataB64));
        _dirty = false;
        _saveRequest?.TrySetResult(true);
        _saveRequest = null;

        return new Dictionary<string, object?>
        {
            ["ok"] = true,
            ["path"] = target,
            ["name"] = Path.GetFileName(target),
        };
    }

    private async Task<Dictionary<string, object?>> ExportPdfAsync(JsonElement root)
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
            return new Dictionary<string, object?> { ["ok"] = false, ["error"] = "print failed" };
        }

        return new Dictionary<string, object?>
        {
            ["ok"] = true,
            ["path"] = target,
            ["name"] = Path.GetFileName(target),
        };
    }

    private static double? GetNumber(JsonElement root, string name)
    {
        return root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number
            ? value.GetDouble()
            : null;
    }

    private async void OnClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (_allowClose || !_dirty)
        {
            return;
        }

        e.Cancel = true;

        var answer = MessageBox.Show(
            this,
            "فيه تعديلات مش متحفظة.\nتحفظ قبل ما تقفل؟",
            "DocEdit",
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
        }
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
}
