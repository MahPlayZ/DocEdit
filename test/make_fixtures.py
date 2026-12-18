#!/usr/bin/env python3
"""Build the document fixtures used by the fidelity and failure-path checks."""
import os
import random
import shutil

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Pt, Inches, RGBColor
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.packuri import PackURI
from docx.opc.part import Part
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'fixtures')
os.makedirs(OUT, exist_ok=True)


def set_rtl(par):
    from docx.oxml import OxmlElement
    pPr = par._p.get_or_add_pPr()
    pPr.append(OxmlElement('w:bidi'))


def rtl_run(run):
    from docx.oxml import OxmlElement
    rPr = run._element.get_or_add_rPr()
    rPr.append(OxmlElement('w:rtl'))
    rPr.append(OxmlElement('w:cs'))


def nested_lists(path):
    doc = Document()
    doc.add_heading('Nested lists', level=1)
    doc.add_paragraph('Top level item', style='List Number')
    doc.add_paragraph('Second level item', style='List Number 2')
    doc.add_paragraph('Third level item', style='List Number 3')
    doc.add_paragraph('Back to second level', style='List Number 2')
    doc.add_paragraph('Top level again', style='List Number')
    doc.add_paragraph('Bullet one', style='List Bullet')
    doc.add_paragraph('Bullet nested', style='List Bullet 2')
    doc.add_paragraph('Bullet deep', style='List Bullet 3')
    doc.save(path)


def merged_cells(path):
    doc = Document()
    doc.add_heading('Merged cells', level=1)
    table = doc.add_table(rows=4, cols=4)
    table.style = 'Table Grid'
    for r in range(4):
        for c in range(4):
            table.cell(r, c).text = f'r{r}c{c}'
    # horizontal merge across row 0
    a = table.cell(0, 0)
    b = table.cell(0, 2)
    a.merge(b)
    table.cell(0, 0).text = 'merged across three columns'
    # vertical merge down column 0
    v = table.cell(2, 0)
    v.merge(table.cell(3, 0))
    table.cell(2, 0).text = 'merged down two rows'
    doc.save(path)


def header_footer(path):
    doc = Document()
    section = doc.sections[0]
    header = section.header
    header.is_linked_to_previous = False
    hp = header.paragraphs[0]
    hp.text = 'DocEdit header — رأس الصفحة'
    hp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer = section.footer
    footer.is_linked_to_previous = False
    fp = footer.paragraphs[0]
    fp.text = 'Footer — تذييل '
    # page number field in the footer
    run = fp.add_run()
    fld = parse_xml(
        '<w:fldSimple %s w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>' % nsdecls('w')
    )
    fp._p.append(fld)
    doc.add_paragraph('Body text with a header and a footer.')
    doc.save(path)


TEXTBOX_XML = (
    '<w:p %s>'
    '<w:r>'
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
    '<mc:Choice Requires="wps">'
    '<w:drawing xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
    ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    ' xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">'
    '<wp:anchor behindDoc="0" distT="0" distB="0" distL="114300" distR="114300" simplePos="0"'
    ' locked="0" layoutInCell="1" allowOverlap="1" relativeHeight="251658240">'
    '<wp:simplePos x="0" y="0"/>'
    '<wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH>'
    '<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>'
    '<wp:extent cx="2743200" cy="914400"/><wp:wrapNone/>'
    '<wp:docPr id="101" name="TextBox 1"/>'
    '<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">'
    '<wps:wsp><wps:cNvSpPr txBox="1"/>'
    '<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2743200" cy="914400"/></a:xfrm>'
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></wps:spPr>'
    '<wps:txbx><w:txbxContent><w:p><w:r><w:t>Text box content here</w:t></w:r></w:p></w:txbxContent></wps:txbx>'
    '<wps:bodyPr/></wps:wsp>'
    '</a:graphicData></a:graphic></wp:anchor></w:drawing>'
    '</mc:Choice><mc:Fallback/></mc:AlternateContent>'
    '</w:r></w:p>'
) % nsdecls('w')

FOOTNOTES_XML = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>'
    '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
    '<w:footnote w:id="1"><w:p><w:r><w:t xml:space="preserve">Footnote text: حاشية سفلية</w:t></w:r></w:p></w:footnote>'
    '</w:footnotes>'
)


def textbox(path):
    doc = Document()
    doc.add_heading('Text box', level=1)
    doc.add_paragraph('Before the text box.')
    doc.element.body.append(parse_xml(TEXTBOX_XML))
    doc.add_paragraph('After the text box.')
    doc.save(path)


def footnote(path):
    doc = Document()
    doc.add_heading('Footnote', level=1)
    p = doc.add_paragraph('A sentence that carries a footnote')
    run = p.add_run()
    run._r.append(parse_xml('<w:rPr %s><w:rStyle w:val="FootnoteReference"/></w:rPr>' % nsdecls('w')))
    run._r.append(parse_xml('<w:footnoteReference %s w:id="1"/>' % nsdecls('w')))
    p.add_run('.')
    doc.save(path)

    # add the footnotes part to the package afterwards
    import zipfile
    from docx.opc.package import OpcPackage

    doc2 = Document(path)
    part = Part(
        PackURI('/word/footnotes.xml'),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml',
        FOOTNOTES_XML.encode('utf-8'),
        doc2.part.package,
    )
    doc2.part.relate_to(part, RT.FOOTNOTES)
    doc2.save(path)


def mixed_rtl(path):
    doc = Document()
    doc.add_heading('Mixed direction', level=1)
    p1 = doc.add_paragraph('This paragraph runs left to right, English only.')
    p2 = doc.add_paragraph()
    set_rtl(p2)
    p2.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r = p2.add_run('وهذه فقرة عربية من اليمين إلى اليسار داخل نفس المستند.')
    rtl_run(r)
    doc.add_paragraph('And back to a left-to-right paragraph.')
    p4 = doc.add_paragraph()
    set_rtl(p4)
    r4 = p4.add_run('فقرة عربية تانية في آخر المستند.')
    rtl_run(r4)
    doc.save(path)


def long_document(path):
    doc = Document()
    doc.add_heading('Long document', level=1)
    for i in range(1, 401):
        doc.add_paragraph(
            f'Paragraph {i}. The quick brown fox jumps over the lazy dog while the document '
            f'keeps growing to exercise pagination, layout and save performance.'
        )
        if i % 50 == 0:
            table = doc.add_table(rows=2, cols=3)
            table.style = 'Table Grid'
            for c in range(3):
                table.cell(0, c).text = f'head {c}'
                table.cell(1, c).text = f'row {i}'
    doc.save(path)


def heavy_document(path, target_mb=50):
    """A large document made of incompressible images."""
    random.seed(7)
    doc = Document()
    doc.add_heading('Heavy document', level=1)
    doc.add_paragraph('A large file used to check loading and saving a heavy document.')
    tmp = os.path.join(OUT, '_noise.png')
    made = 0
    index = 0
    while made < target_mb * 1024 * 1024:
        index += 1
        w, h = 900, 700
        img = Image.frombytes('RGB', (w, h), bytes(random.getrandbits(8) for _ in range(w * h * 3)))
        img.save(tmp, format='PNG', compress_level=1)
        size = os.path.getsize(tmp)
        doc.add_picture(tmp, width=Inches(3.2))
        made += size
        if index > 60:
            break
    doc.save(path)
    if os.path.exists(tmp):
        os.remove(tmp)


def broken_files():
    src = os.path.join(OUT, 'nested-lists.docx')
    data = open(src, 'rb').read()
    with open(os.path.join(OUT, 'corrupt.docx'), 'wb') as fh:
        fh.write(data[: len(data) // 2])
    with open(os.path.join(OUT, 'not-a-docx.docx'), 'wb') as fh:
        fh.write(b'This is a plain text file with a docx extension.\n' * 20)


def encrypted():
    try:
        import msoffcrypto
        from msoffcrypto.format.ooxml import OOXMLFile

        src = os.path.join(OUT, 'mixed-rtl.docx')
        dst = os.path.join(OUT, 'password.docx')
        with open(src, 'rb') as fin, open(dst, 'wb') as fout:
            OOXMLFile(fin).encrypt('DocEdit-2026', fout)
        return os.path.exists(dst) and os.path.getsize(dst) > 0
    except Exception as exc:  # noqa: BLE001
        print('could not create the encrypted fixture:', exc)
        return False


def main():
    nested_lists(os.path.join(OUT, 'nested-lists.docx'))
    merged_cells(os.path.join(OUT, 'merged-cells.docx'))
    header_footer(os.path.join(OUT, 'header-footer.docx'))
    textbox(os.path.join(OUT, 'textbox.docx'))
    footnote(os.path.join(OUT, 'footnote.docx'))
    mixed_rtl(os.path.join(OUT, 'mixed-rtl.docx'))
    long_document(os.path.join(OUT, 'long.docx'))
    broken_files()
    encrypted()
    if not os.path.exists(os.path.join(OUT, 'heavy.docx')):
        heavy_document(os.path.join(OUT, 'heavy.docx'))
    for name in sorted(os.listdir(OUT)):
        size = os.path.getsize(os.path.join(OUT, name))
        print(f'{name:24s} {size/1024/1024:8.2f} MB')


if __name__ == '__main__':
    main()
