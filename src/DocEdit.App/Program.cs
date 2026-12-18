using System;
using System.Windows;

namespace DocEdit;

public static class Program
{
    [STAThread]
    public static void Main(string[] args)
    {
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        var window = new MainWindow(args);
        app.MainWindow = window;
        window.Show();
        app.Run();
    }
}
