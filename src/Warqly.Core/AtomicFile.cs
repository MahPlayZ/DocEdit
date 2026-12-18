using System;
using System.IO;

namespace Warqly.Core;

/// <summary>
/// Writes a document without ever leaving a half-written file where the original was:
/// the bytes go to a temporary file in the same folder, are flushed to the disk, and only
/// then replace the target. One .bak generation is kept.
/// </summary>
public static class AtomicFile
{
    public static void Write(string target, byte[] bytes)
    {
        var full = Path.GetFullPath(target);
        var folder = Path.GetDirectoryName(full) ?? ".";
        var temp = Path.Combine(folder, "." + Path.GetFileName(full) + ".saving");
        var backup = full + ".bak";

        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 64 * 1024, FileOptions.WriteThrough))
        {
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(true);
        }

        try
        {
            if (File.Exists(full))
            {
                try
                {
                    File.Replace(temp, full, backup, true);
                    return;
                }
                catch (PlatformNotSupportedException)
                {
                }
                catch (IOException)
                {
                }

                File.Copy(full, backup, true);
                File.Move(temp, full, true);
                return;
            }

            File.Move(temp, full);
        }
        catch
        {
            TryDelete(temp);
            throw;
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch
        {
        }
    }
}

/// <summary>The state of a file on disk, so a save can notice it changed underneath us.</summary>
public readonly record struct FileStamp(DateTime WrittenUtc, long Length)
{
    public static FileStamp? Capture(string path)
    {
        try
        {
            var info = new FileInfo(path);
            return info.Exists ? new FileStamp(info.LastWriteTimeUtc, info.Length) : null;
        }
        catch
        {
            return null;
        }
    }

    public static bool Changed(string path, FileStamp? known)
    {
        if (known is null)
        {
            return false;
        }
        var now = Capture(path);
        if (now is null)
        {
            return true;
        }
        return now.Value.WrittenUtc != known.Value.WrittenUtc || now.Value.Length != known.Value.Length;
    }
}
