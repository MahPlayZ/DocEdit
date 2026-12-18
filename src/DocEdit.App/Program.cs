using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;

namespace DocEdit;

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
                    "DocEdit",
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

        try
        {
            var window = new MainWindow(args, selfTest);
            app.MainWindow = window;
            window.Show();
            app.Run();
        }
        catch (Exception ex)
        {
            AppLog.Write("startup failed", ex);
            if (!selfTest)
            {
                MessageBox.Show(AppLog.Friendly(ex), "DocEdit", MessageBoxButton.OK, MessageBoxImage.Error);
            }
            Environment.Exit(1);
        }
    }
}

/// <summary>Logging and the plain-Arabic wording of failures.</summary>
public static class AppLog
{
    public static string StateFolder()
    {
        var dir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "DocEdit");
        Directory.CreateDirectory(dir);
        return dir;
    }

    public static string LogPath => Path.Combine(StateFolder(), "log.txt");

    public static void Write(string message, Exception? error = null)
    {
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
