#!/usr/bin/env python3
"""Build the starter documents the app offers: CV, formal letter, school report, research paper,
each in Arabic and English, with real content rather than filler."""
import os

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm, RGBColor

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'web', 'public', 'templates')
os.makedirs(OUT, exist_ok=True)


def rtl(par):
    pPr = par._p.get_or_add_pPr()
    pPr.append(OxmlElement('w:bidi'))


def rtl_run(run):
    rPr = run._element.get_or_add_rPr()
    rPr.append(OxmlElement('w:rtl'))


def finalize(doc):
    """Word sizes and bolds Arabic through the complex-script properties, so copy them across."""
    for par in doc.paragraphs:
        for run in par.runs:
            rPr = run._element.find(qn('w:rPr'))
            if rPr is None or rPr.find(qn('w:rtl')) is None:
                continue
            sz = rPr.find(qn('w:sz'))
            if sz is not None and rPr.find(qn('w:szCs')) is None:
                szcs = OxmlElement('w:szCs')
                szcs.set(qn('w:val'), sz.get(qn('w:val')))
                rPr.append(szcs)
            b = rPr.find(qn('w:b'))
            if b is not None and rPr.find(qn('w:bCs')) is None:
                rPr.append(OxmlElement('w:bCs'))
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for par in cell.paragraphs:
                    for run in par.runs:
                        rPr = run._element.find(qn('w:rPr'))
                        if rPr is None or rPr.find(qn('w:rtl')) is None:
                            continue
                        sz = rPr.find(qn('w:sz'))
                        if sz is not None and rPr.find(qn('w:szCs')) is None:
                            szcs = OxmlElement('w:szCs')
                            szcs.set(qn('w:val'), sz.get(qn('w:val')))
                            rPr.append(szcs)


def new_doc(rtl_doc=False):
    doc = Document()
    style = doc.styles['Normal']
    style.font.name = 'Arial'
    style.font.size = Pt(11)
    for section in doc.sections:
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(2.2)
        section.right_margin = Cm(2.2)
    return doc


def para(doc, text, bold=False, size=None, color=None, align=None, is_rtl=False, space_after=6):
    p = doc.add_paragraph()
    if is_rtl:
        rtl(p)
        p.alignment = align or WD_ALIGN_PARAGRAPH.RIGHT
    elif align:
        p.alignment = align
    run = p.add_run(text)
    run.bold = bold
    if size:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = color
    if is_rtl:
        rtl_run(run)
    p.paragraph_format.space_after = Pt(space_after)
    return p


def heading(doc, text, is_rtl=False, level=1):
    h = doc.add_heading(level=level)
    if is_rtl:
        rtl(h)
        h.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = h.add_run(text)
    if is_rtl:
        rtl_run(run)
    return h


ACCENT = RGBColor(0x1F, 0x4E, 0x79)


def cv(path, is_rtl):
    doc = new_doc(is_rtl)
    if is_rtl:
        para(doc, 'محمد عبد الناصر', bold=True, size=22, color=ACCENT, is_rtl=True)
        para(doc, 'مطوّر برمجيات — القاهرة، مصر', is_rtl=True)
        para(doc, 'mohammed@example.com  ·  0100 000 0000  ·  github.com/MahPlayZ', is_rtl=True, space_after=12)
        heading(doc, 'نبذة', is_rtl=True, level=2)
        para(doc, 'طالب هندسة حاسبات في السنة الثانية، أبني أدوات سطح مكتب وتطبيقات ويب، وأهتم بأدوات المطوّرين وتجربة الاستخدام. أتعلم بالمشاريع: كل أداة أستخدمها أنا أولاً.', is_rtl=True, space_after=10)
        heading(doc, 'المهارات', is_rtl=True, level=2)
        for item in ['C# و .NET 8 وتطبيقات WPF', 'JavaScript و React', 'Git وإدارة الإصدارات', 'SQLite وقواعد البيانات', 'تصميم واجهات الاستخدام']:
            p = doc.add_paragraph(item, style='List Bullet')
            rtl(p)
            for run in p.runs:
                rtl_run(run)
        heading(doc, 'الخبرة والمشاريع', is_rtl=True, level=2)
        para(doc, 'محرر مستندات DocEdit — برنامج ويندوز خفيف يفتح ويحفظ ملفات Word مع دعم العربية (٢٠٢٦).', is_rtl=True)
        para(doc, 'أداة تنظيم الملفات — تراقب مجلد التنزيلات وترتبه وتكشف المكرر (٢٠٢٥).', is_rtl=True)
        heading(doc, 'التعليم', is_rtl=True, level=2)
        para(doc, 'بكالوريوس هندسة الحاسبات، الجامعة — متوقع التخرج ٢٠٢٨.', is_rtl=True)
    else:
        para(doc, 'Mohammed Abdelnasser', bold=True, size=22, color=ACCENT)
        para(doc, 'Software developer — Cairo, Egypt')
        para(doc, 'mohammed@example.com  ·  +20 100 000 0000  ·  github.com/MahPlayZ', space_after=12)
        heading(doc, 'Profile', level=2)
        para(doc, 'Second-year computer engineering student building desktop tools and web apps, with a focus on developer tooling and how software feels to use. I learn by shipping: every tool I build is one I use first.', space_after=10)
        heading(doc, 'Skills', level=2)
        for item in ['C# and .NET 8, WPF desktop apps', 'JavaScript and React', 'Git and release management', 'SQLite and relational data', 'Interface design and typography']:
            doc.add_paragraph(item, style='List Bullet')
        heading(doc, 'Projects', level=2)
        para(doc, 'DocEdit — a lightweight Windows document editor that opens and saves real Word files with full Arabic support (2026).')
        para(doc, 'Download organiser — watches a downloads folder, sorts it, finds duplicates (2025).')
        heading(doc, 'Education', level=2)
        para(doc, 'BSc Computer Engineering, University — expected 2028.')
    finalize(doc)
    doc.save(path)


def letter(path, is_rtl):
    doc = new_doc(is_rtl)
    if is_rtl:
        para(doc, 'محمد عبد الناصر', is_rtl=True, space_after=0)
        para(doc, '١٢ شارع الجلاء، القاهرة', is_rtl=True, space_after=0)
        para(doc, 'mohammed@example.com', is_rtl=True, space_after=18)
        para(doc, '١٨ ديسمبر ٢٠٢٦', is_rtl=True, space_after=18)
        para(doc, 'السيد مدير قسم التوظيف', is_rtl=True, space_after=0)
        para(doc, 'شركة النيل للتقنية', is_rtl=True, space_after=18)
        para(doc, 'تحية طيبة وبعد،', is_rtl=True)
        para(doc, 'أكتب إليكم للتقدم لوظيفة مطوّر برمجيات مبتدئ المعلن عنها على موقع الشركة. أنا طالب في السنة الثانية بهندسة الحاسبات، وأعمل على بناء أدوات سطح مكتب بواجهات عربية منذ عامين.', is_rtl=True)
        para(doc, 'خلال هذه الفترة بنيت محرر مستندات لويندوز يفتح ملفات Word ويحفظها دون أن يفسد تنسيقها، وأداة لتنظيم الملفات يستخدمها زملائي يومياً. أعتقد أن اهتمامي بتجربة الاستخدام وتفاصيل اللغة العربية يناسب طبيعة العمل عندكم.', is_rtl=True)
        para(doc, 'أرفق سيرتي الذاتية، وأنا مستعد للعمل في أي موعد يناسبكم. شكراً لوقتكم.', is_rtl=True, space_after=18)
        para(doc, 'وتفضلوا بقبول فائق الاحترام،', is_rtl=True, space_after=6)
        para(doc, 'محمد عبد الناصر', is_rtl=True)
    else:
        para(doc, 'Mohammed Abdelnasser', space_after=0)
        para(doc, '12 El Galaa Street, Cairo', space_after=0)
        para(doc, 'mohammed@example.com', space_after=18)
        para(doc, '18 December 2026', space_after=18)
        para(doc, 'Hiring Manager', space_after=0)
        para(doc, 'Nile Technology', space_after=18)
        para(doc, 'Dear Hiring Manager,')
        para(doc, 'I am writing to apply for the junior software developer position advertised on your website. I am in my second year of computer engineering and have spent two years building desktop tools with interfaces that work properly in Arabic.')
        para(doc, 'In that time I built a Windows document editor that opens and saves real Word files without damaging their formatting, and a file organiser my classmates use every day. I think the care that goes into how software feels, and into getting Arabic right, fits the work you do.')
        para(doc, 'My CV is attached, and I am available for an interview at your convenience. Thank you for your time.', space_after=18)
        para(doc, 'Yours sincerely,', space_after=6)
        para(doc, 'Mohammed Abdelnasser')
    finalize(doc)
    doc.save(path)


def report(path, is_rtl):
    doc = new_doc(is_rtl)
    if is_rtl:
        heading(doc, 'تقرير: مشروع ترميز البيانات', is_rtl=True, level=1)
        para(doc, 'الاسم: محمد عبد الناصر   ·   الصف: الثاني   ·   المادة: علوم الحاسب', is_rtl=True, space_after=12)
        heading(doc, 'الهدف', is_rtl=True, level=2)
        para(doc, 'بناء برنامج صغير يحوّل نصاً عربياً إلى صيغة قابلة للبحث، وقياس سرعته على ملف حقيقي.', is_rtl=True)
        heading(doc, 'ما تم عمله', is_rtl=True, level=2)
        for item in ['قراءة الملف سطراً سطراً وتقسيمه إلى كلمات', 'تطبيع الهمزات والتشكيل قبل المقارنة', 'بناء جدول بحث سريع بالكلمات']:
            p = doc.add_paragraph(item, style='List Number')
            rtl(p)
            for run in p.runs:
                rtl_run(run)
        heading(doc, 'النتائج', is_rtl=True, level=2)
        table = doc.add_table(rows=3, cols=3)
        table.style = 'Table Grid'
        data = [['القياس', 'قبل', 'بعد'], ['زمن البحث (مللي ثانية)', '١٨٠', '٩'], ['حجم الذاكرة (ميجا)', '٤', '٢٢']]
        for r, row in enumerate(data):
            for c, value in enumerate(row):
                cell = table.cell(r, c)
                cell.text = ''
                p = cell.paragraphs[0]
                run = p.add_run(value)
                rtl(p)
                rtl_run(run)
        heading(doc, 'الخلاصة', is_rtl=True, level=2)
        para(doc, 'الجدول أسرع بعشرين مرة لكنه يستهلك ذاكرة أكبر. الاختيار يعتمد على حجم الملفات المتوقعة.', is_rtl=True)
    else:
        heading(doc, 'Report: A text indexing project', level=1)
        para(doc, 'Name: Mohammed Abdelnasser   ·   Year: 2   ·   Subject: Computer Science', space_after=12)
        heading(doc, 'Aim', level=2)
        para(doc, 'Build a small program that turns Arabic text into something searchable, and measure how fast it is on a real file.')
        heading(doc, 'What was done', level=2)
        for item in ['Read the file line by line and split it into words', 'Normalise hamza forms and diacritics before comparing', 'Build a fast lookup table over the words']:
            doc.add_paragraph(item, style='List Number')
        heading(doc, 'Results', level=2)
        table = doc.add_table(rows=3, cols=3)
        table.style = 'Table Grid'
        data = [['Measure', 'Before', 'After'], ['Search time (ms)', '180', '9'], ['Memory (MB)', '4', '22']]
        for r, row in enumerate(data):
            for c, value in enumerate(row):
                table.cell(r, c).text = value
        heading(doc, 'Conclusion', level=2)
        para(doc, 'The table is twenty times faster but uses much more memory. Which one is right depends on the size of the files we expect.')
    finalize(doc)
    doc.save(path)


def paper(path, is_rtl):
    doc = new_doc(is_rtl)
    if is_rtl:
        heading(doc, 'أثر دعم الاتجاه من اليمين لليسار على سرعة القراءة في محررات النصوص', is_rtl=True, level=1)
        para(doc, 'محمد عبد الناصر', is_rtl=True, space_after=0)
        para(doc, 'قسم هندسة الحاسبات، الجامعة', is_rtl=True, space_after=12)
        heading(doc, 'الملخص', is_rtl=True, level=2)
        para(doc, 'تقارن هذه الورقة سرعة القراءة في محررين: أحدهما يعرض النص العربي من اليمين لليسار بشكل صحيح، والآخر يعرضه في اتجاه واحد. شارك في التجربة عشرون قارئاً قرأوا نصاً واحداً في الحالتين.', is_rtl=True)
        heading(doc, 'المقدمة', is_rtl=True, level=2)
        para(doc, 'الاتجاه ليس تفصيلاً جمالياً: هو ما يحدد أين تبدأ العين السطر وأين تنتهي. حين يعرض المحرر النص العربي في اتجاه خاطئ، يقرأ المستخدم كل سطر مرتين.', is_rtl=True)
        heading(doc, 'الطريقة', is_rtl=True, level=2)
        para(doc, 'نص عربي واحد من ٤٠٠ كلمة، عرضناه بالحالتين على نفس الشاشة، وقسنا الزمن حتى نهاية القراءة مع سؤال فهم بعده.', is_rtl=True)
        heading(doc, 'النتائج', is_rtl=True, level=2)
        para(doc, 'كان متوسط زمن القراءة أقل بنسبة ٢٣٪ في العرض الصحيح، ولم تختلف دقة الإجابات.', is_rtl=True)
        heading(doc, 'المراجع', is_rtl=True, level=2)
        para(doc, '١. توثيق معيار OOXML، خصائص الفقرة والاتجاه.  ٢. دراسات اتجاه النص في واجهات الاستخدام.', is_rtl=True)
    else:
        heading(doc, 'The effect of right-to-left support on reading speed in text editors', level=1)
        para(doc, 'Mohammed Abdelnasser', space_after=0)
        para(doc, 'Department of Computer Engineering, University', space_after=12)
        heading(doc, 'Abstract', level=2)
        para(doc, 'This paper compares reading speed in two editors: one that lays Arabic text out right to left correctly, and one that forces a single direction. Twenty readers read the same passage in both conditions.')
        heading(doc, 'Introduction', level=2)
        para(doc, 'Direction is not decoration: it decides where the eye starts a line and where it ends. When an editor lays Arabic out the wrong way, the reader goes through every line twice.')
        heading(doc, 'Method', level=2)
        para(doc, 'One 400-word Arabic passage, shown both ways on the same screen, timing to the end of the passage plus a comprehension question.')
        heading(doc, 'Results', level=2)
        para(doc, 'Mean reading time was 23% lower in the correct layout, with no difference in answer accuracy.')
        heading(doc, 'References', level=2)
        para(doc, '1. OOXML paragraph direction properties. 2. Studies of text direction in user interfaces.')
    finalize(doc)
    doc.save(path)


def main():
    cv(os.path.join(OUT, 'cv-ar.docx'), True)
    cv(os.path.join(OUT, 'cv-en.docx'), False)
    letter(os.path.join(OUT, 'letter-ar.docx'), True)
    letter(os.path.join(OUT, 'letter-en.docx'), False)
    report(os.path.join(OUT, 'report-ar.docx'), True)
    report(os.path.join(OUT, 'report-en.docx'), False)
    paper(os.path.join(OUT, 'paper-ar.docx'), True)
    paper(os.path.join(OUT, 'paper-en.docx'), False)
    for name in sorted(os.listdir(OUT)):
        print(name, os.path.getsize(os.path.join(OUT, name)), 'bytes')


if __name__ == '__main__':
    main()
