# Warqly

محرر مستندات Word خفيف لويندوز: يفتح ملفات `.docx` الحقيقية ويحفظها من غير ما يبوّظ التنسيق، ويدعم العربي من اليمين للشمال زي الإنجليزي.

A lightweight Word-like editor for Windows: opens real `.docx` files, edits them, and saves them back without wrecking the formatting. Arabic right-to-left works the same as English.

---

## عربي

**الاسم اتغيّر من DocEdit لـ Warqly.** بيانات البرنامج بقت في `%LOCALAPPDATA%\Warqly`. لو عندك فولدر قديم باسم `DocEdit`، البرنامج بينقله تلقائياً أول مرة، وبكده أي نسخة غير محفوظة كانت جواه هتتعرض عليك عادي. لو النقل فشل، بيكتب السبب في `log.txt` ومش بيمسح حاجة.

### التشغيل

1. نزّل `Warqly.exe`.
2. دوس عليه دوبل كليك. مفيش تثبيت، ومفيش حاجة تتحمّل من النت.
3. لو ظهرت رسالة بتقول إن مكوّن **WebView2** ناقص: ده مكوّن مجاني من مايكروسوفت، ويندوز 11 فيه جاهز، و Windows 10 LTSC غالباً لأ. نزّل `MicrosoftEdgeWebView2RuntimeInstallerX64.exe` (حوالي 281 ميجا) وشغّله مرة واحدة، وبعدها البرنامج هيفتح عادي.

### لو المكوّن ناقص

البرنامج بيقولك بوضوح لو WebView2 مش متثبت، وبيقدم طريقتين رسميتين من مايكروسوفت: ملف Bootstrapper صغير لو النت شغال، أو Offline Installer كبير لو الجهاز مش متصل. الصفحة الرسمية فيها الاتنين: https://developer.microsoft.com/microsoft-edge/webview2/

### فحص ذاتي

```
Warqly.exe --selftest
```

بيشغّل فحوصات من غير ما يفتح نافذة، ويكتب تقرير في `%LOCALAPPDATA%\Warqly\selftest.json`. لو حصلت مشكلة على جهازك، ابعت الملف ده ومعاه `log.txt` من نفس الفولدر.

### اللي شغال دلوقتي

- فتح وحفظ `.docx` (بما فيها العناوين والقوايم والجداول والصور والخطوط والألوان).
- الكتابة والتنسيق: بولد، إيتاليك، أندرلاين، نوع الخط وحجمه ولونه، عناوين، محاذاة، اتجاه النص.
- قوايم نقط وأرقام، جداول، إدراج صور.
- بحث واستبدال، عد الكلمات والصفحات.
- أكتر من مستند مفتوح في نفس الوقت، كل واحد بتاريخ تراجع مستقل.
- نسخة احتياطية تلقائية كل ٣٠ ثانية، ولو البرنامج قفل قبل الحفظ بيسألك تفتحها.
- قوالب جاهزة بمحتوى حقيقي: سيرة ذاتية، خطاب رسمي، تقرير مدرسي، ورقة بحثية، عربي وإنجليزي.
- تصدير PDF و Markdown و HTML، وطباعة.
- تدقيق إملائي عربي وإنجليزي، بتقدر تتجاهل الكلمة أو تضيفها لقاموسك.
- لغة الواجهة عربي أو إنجليزي، ولغة المستند واتجاهه مش بيتأثروا بيها.
- العربي من اليمين للشمال.

### اللي لسه مش موجود

- تتبع التغييرات والتعليقات.
- مطابقة صفحة بصفحة لتخطيط Word بالظبط.
- صيغ `.doc` القديمة و `.rtf`.
- التدقيق الإملائي والعربي متعدد اللغات.
- الملفات الضخمة جداً (مئات الصفحات) هتبقى بطيئة.

النسخة دي أول بناء قابل للتجربة، مش منتج نهائي.

### النسخة ٠.٤.٠

- زرار لغة الواجهة: عربي أو إنجليزي، بيتحفظ بين التشغيلات. الجهاز العربي بيبدأ عربي وغيره بيبدأ إنجليزي. لغة المستند نفسه واتجاهه مش بيتأثروا بالتبديل.
- الكلمة اللي التدقيق بيعلّم عليها بقى ليها «تجاهل» و«أضف للقاموس»، والكلمات المضافة بتتحفظ في `%LOCALAPPDATA%\Warqly` وباينالك تقدر تشيلها.

### النسخة ٠.٣.٠

- الاسم بقى Warqly، وبيانات البرنامج في `%LOCALAPPDATA%\Warqly`، وفولدر `DocEdit` القديم بينتقل تلقائياً.
- الحفظ بقى آمن: بيكتب في ملف مؤقت وينقله على الملف الأصلي، وبيحتفظ بنسخة `.bak` واحدة، وبيسأل قبل ما يكتب فوق ملف اتغيّر من برنامج تاني.
- علامة «معدّل» بقت لكل مستند على حدة، ومش بتظهر لمجرد فتح الملف.
- الطباعة بتستنى لحد ما مهمة الطباعة تخلص بدل ما تطلع ورق فاضي.
- تصدير Markdown و HTML بقى فيه روابط الصور واللينكات والقوايم المتداخلة صح.
- نسخة استرجاع لكل مستند مفتوح، مش للمستند النشط بس.
- الملف نفسه مش بيتفتح مرتين، والبرنامج مش بيشتغل نسختين.
- المسارات الطويلة بتشتغل.
- القوايم العربية من اليمين لليسار بقت النقطة جنب السطر مش بعيدة عنه.

### النسخة ٠.٢.٠

- أكتر من مستند مفتوح في تابات، كل واحد بتاريخ تراجع وحالة حفظ مستقلة.
- نسخة احتياطية تلقائية كل ٣٠ ثانية، وبتترجع تعرض عليك في التشغيل اللي بعده لو البرنامج قفل قبل الحفظ.
- تصدير PDF و Markdown و HTML، وطباعة.
- أزرار رأس الصفحة والتذييل ورقم الصفحة، وبتتحفظ كأجزاء Word حقيقية.
- قوالب: سيرة ذاتية، خطاب رسمي، تقرير مدرسي، ورقة بحثية، عربي وإنجليزي.
- اختصارات Word نفسها.

### الرخصة

المشروع ده تحت رخصة **GPL-3.0**. النص الكامل في [`LICENSE`](LICENSE).

محرّك المستندات `@docx-editor.dev` تحت Apache-2.0، وهي متوافقة مع GPLv3، والتفاصيل في [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

### البناء من المصدر

```bash
# 1) واجهة المحرر
npm --prefix web install
npm --prefix web run build

# 2) البرنامج
dotnet publish src/Warqly.App -c Release -r win-x64 --self-contained -o release/win-x64
```

محتاج .NET 8 SDK و Node 20+.

### المكوّنات

- محرّك تحرير المستندات: [`@docx-editor.dev`](https://www.docx-editor.dev/) برخصة Apache-2.0. التفاصيل في `THIRD_PARTY_NOTICES.md`.
- الخطوط المرفقة برخص OFL و GUST.
- الإطار: WPF على .NET 8، والعرض عبر Microsoft Edge WebView2.

---

## English

**Renamed from DocEdit to Warqly.** App data now lives in `%LOCALAPPDATA%\Warqly`. If an old `DocEdit` folder exists, the app moves it across on first run, so a recovered document sitting in it is still offered back. If the move fails it writes the reason to `log.txt` and deletes nothing.

### If the runtime is missing

Warqly says so plainly and offers Microsoft's two documented routes: the small bootstrapper when the machine is online, or the offline installer when it is not. Both are on https://developer.microsoft.com/microsoft-edge/webview2/

### Self test

```
Warqly.exe --selftest
```

Runs the checks that need no window and writes `%LOCALAPPDATA%\Warqly\selftest.json`. If something fails on your machine, that file and `log.txt` next to it say where.

### Run it

1. Download `Warqly.exe`.
2. Double-click it. Nothing to install, nothing downloaded at runtime.
3. If it says the **WebView2** runtime is missing: that is a free Microsoft component. Windows 11 ships it; Windows 10 LTSC usually does not. Install `MicrosoftEdgeWebView2RuntimeInstallerX64.exe` (about 281 MB) once, then start Warqly again.

### What works today

- Open and save `.docx` with headings, lists, tables, images, fonts and colours preserved. A document that is only opened and saved keeps every part it had, its text and its images, and nothing of ours is added. That is a promise about the content, not about the bytes: a file Word wrote is re-serialised when it is saved, and two packages can hold the same document.
- Typing and formatting: bold, italic, underline, font family, size, colour, headings, alignment, text direction.
- Bulleted and numbered lists, tables, image insert.
- Find and replace, word and page count.
- Several documents open at once, each with its own undo history.
- An automatic shadow copy every 30 seconds, offered back on the next launch if the app closed before a save.
- Starter documents with real content: CV, formal letter, school report, research paper, in Arabic and English.
- Export to PDF, Markdown and HTML, and printing.
- Spell checking in Arabic and English, with ignore and add-to-dictionary.
- An interface language switch, Arabic or English; the document's own language and direction are untouched.
- Arabic right-to-left.

### What does not work yet

- Tracked changes and comments.
- Pixel-exact parity with Word page layout.
- Legacy `.doc` and `.rtf`.
- Full spell checking.
- Very large documents (hundreds of pages) will feel slow.

This is an early build meant to be tried, not a finished product.

### v0.4.0

- An interface language switch, Arabic or English, remembered between runs. A machine set to Arabic starts in Arabic, anything else in English. The document's own language and direction are never touched by the switch.
- A word the checker flags can be dismissed: ignore it, or add it to your own dictionary. Added words are kept in `%LOCALAPPDATA%\Warqly`, listed in the app, and removable.

### v0.3.0

- Renamed to Warqly; app data lives in `%LOCALAPPDATA%\Warqly`, and an old `DocEdit` folder is moved across on first run.
- Saves are atomic: a temporary file is swapped onto the target, one `.bak` generation is kept, and a file another program changed is never overwritten without asking.
- The modified marker is per document and no longer appears just because a file was opened.
- Printing waits for the print job instead of tearing the print view down first.
- Markdown and HTML export carry image and link targets, and nest lists correctly.
- A recovery copy per open document, not only for the active one.
- The same file cannot be open twice, and a second copy of the app will not start.
- Long paths work.
- Arabic right-to-left list markers sit next to their line instead of away from it.

### v0.2.0

- Several documents open at once in tabs, each with its own undo history and unsaved state.
- An automatic shadow copy every 30 seconds, offered back on the next launch if the app closed before a save.
- Export to PDF, Markdown and HTML, and printing.
- Header, footer and page-number controls, saved as real Word header and footer parts.
- Starter documents: CV, formal letter, school report and research paper, in Arabic and English.
- Word's own keyboard shortcuts: Ctrl+B/I/U, Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, Ctrl+A, Ctrl+F, Ctrl+S, Ctrl+Shift+S, Ctrl+P, Ctrl+O, Ctrl+N, Ctrl+W.

### License

This project is licensed under **GPL-3.0**. The full text is in [`LICENSE`](LICENSE).

The document engine `@docx-editor.dev` is Apache-2.0, which is compatible with GPLv3. Details are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

### Build from source

```bash
npm --prefix web install
npm --prefix web run build
dotnet publish src/Warqly.App -c Release -r win-x64 --self-contained -o release/win-x64
```

Needs the .NET 8 SDK and Node 20+.

### Components

- Document engine: [`@docx-editor.dev`](https://www.docx-editor.dev/), Apache-2.0. See `THIRD_PARTY_NOTICES.md`.
- Bundled fonts: OFL and GUST licences.
- Shell: WPF on .NET 8, rendering through Microsoft Edge WebView2.
