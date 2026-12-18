using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;

namespace Warqly;

public static class Program
{
    [STAThread]
    public static void Main(string[] args)
    {
        var selfTest = Array.IndexOf(args, "--selftest") >= 0;

        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };

        // Nothing should ever reach the user as a raw Windows error box.
        app.DispatcherUnhandledException += (_, e) =>
        {
            AppLog.Write("unhandled UI exception", e.Exception);
            if (!selfTest)
            {
                MessageBox.Show(
                    AppLog.Friendly(e.Exception),
                    "Warqly",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error);
            }
            e.Handled = true;
        };

        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            AppLog.Write("unhandled exception", e.ExceptionObject as Exception);

        TaskScheduler.UnobservedTaskException += (_, e) =>
        {
            AppLog.Write("unobserved task exception", e.Exception);
            e.SetObserved();
        };

        // One Warqly at a time: a second copy would let the same file be saved from two places.
        using var single = new Mutex(true, @"Local\Warqly.SingleInstance", out var isFirst);
        if (!isFirst && !selfTest)
        {
            try
            {
                if (EventWaitHandle.TryOpenExisting(@"Local\Warqly.Activate", out var activate))
                {
                    activate.Set();
                }
            }
            catch
            {
                // the other copy may be starting up; nothing to do
            }
            return;
        }

        using var activateSignal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Warqly.Activate");

        try
        {
            var window = new MainWindow(args, selfTest);
            app.MainWindow = window;
            window.Show();

            if (!selfTest)
            {
                var listener = new Thread(() =>
                {
                    while (activateSignal.WaitOne())
                    {
                        window.Dispatcher.BeginInvoke(new Action(() =>
                        {
                            if (window.WindowState == WindowState.Minimized)
                            {
                                window.WindowState = WindowState.Normal;
                            }
                            window.Activate();
                        }));
                    }
                })
                {
                    IsBackground = true,
                };
                listener.Start();
            }

            app.Run();
        }
        catch (Exception ex)
        {
            AppLog.Write("startup failed", ex);
            if (!selfTest)
            {
                MessageBox.Show(AppLog.Friendly(ex), "Warqly", MessageBoxButton.OK, MessageBoxImage.Error);
            }
            Environment.Exit(1);
        }
    }
}

/// <summary>Logging and the plain-Arabic wording of failures.</summary>
public static class AppLog
{
    private static string? _stateFolder;
    private static bool _migrating;

    /// <summary>
    /// Where Warqly keeps its editor files, logs and the recovery copy. On the first run
    /// after the rename, the old DocEdit folder is moved here so an unsaved document that
    /// was sitting in it is still offered back.
    /// </summary>
    public static string StateFolder()
    {
        if (_stateFolder is not null)
        {
            return _stateFolder;
        }

        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var dir = Path.Combine(local, "Warqly");
        var legacy = Path.Combine(local, "DocEdit");

        if (!Directory.Exists(dir) && Directory.Exists(legacy))
        {
            _migrating = true;
            try
            {
                Directory.Move(legacy, dir);
                Write("moved the old DocEdit folder to Warqly");
            }
            catch (Exception ex)
            {
                Write("could not move the old DocEdit folder", ex);
                try
                {
                    CopyFolder(legacy, dir);
                    Write("copied the old DocEdit folder to Warqly instead");
                }
                catch (Exception copyError)
                {
                    Write("could not copy the old DocEdit folder either", copyError);
                }
            }
            finally
            {
                _migrating = false;
            }
        }

        Directory.CreateDirectory(dir);
        _stateFolder = dir;
        return dir;
    }

    private static void CopyFolder(string source, string destination)
    {
        Directory.CreateDirectory(destination);
        foreach (var file in Directory.GetFiles(source))
        {
            File.Copy(file, Path.Combine(destination, Path.GetFileName(file)), true);
        }
        foreach (var folder in Directory.GetDirectories(source))
        {
            CopyFolder(folder, Path.Combine(destination, Path.GetFileName(folder)));
        }
    }

    public static string LogPath => Path.Combine(StateFolder(), "log.txt");

    public static void Write(string message, Exception? error = null)
    {
        if (_migrating)
        {
            return;
        }
        try
        {
            var line = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {message}";
            if (error is not null)
            {
                line += Environment.NewLine + error;
            }
            File.AppendAllText(LogPath, line + Environment.NewLine);
        }
        catch
        {
            // logging must never take the app down
        }
    }

    public static string Friendly(Exception? error)
    {
        return error switch
        {
            UnauthorizedAccessException => "مش قادر أكتب في المكان ده. يمكن الفولدر محمي أو الملف بتاعه صلاحيات مقفولة.",
            DirectoryNotFoundException => "الفولدر اللي اخترته مش موجود.",
            FileNotFoundException => "الملف مش موجود في المكان ده.",
            PathTooLongException => "مسار الملف طويل أوي على ويندوز.",
            IOException io when IsSharingViolation(io) =>
                "الملف مفتوح في برنامج تاني. اقفله وجرّب تاني.",
            IOException => "مش قادر أقرا أو أكتب الملف. يمكن القرص مش متاح أو المساحة خلصت.",
            OutOfMemoryException => "الملف كبير أوي والذاكرة مش كفاية. جرّب تقفل برامج تانية.",
            _ => "حصل خطأ غير متوقع. التفاصيل اتسجلت في ملف السجل.",
        };
    }

    private static bool IsSharingViolation(IOException error)
    {
        // ERROR_SHARING_VIOLATION (32) / ERROR_LOCK_VIOLATION (33)
        var code = error.HResult & 0xFFFF;
        return code == 32 || code == 33;
    }
}
