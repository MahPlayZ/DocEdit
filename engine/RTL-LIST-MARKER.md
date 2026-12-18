# Right-to-left list marker: where the bug is

The marker sits outside the text column for an Arabic list paragraph because the editor
never applies the indent that Word keeps in the paragraph style or the numbering level.
With no indent there is no room reserved for the marker, so it is painted past the column
edge instead of inside it.

## Source

- `https://github.com/eigenpal/docx-editor`, Apache-2.0, package `packages/core`.
- The npm package we build against ships bundled output only (`dist`), so the fix has to
  come from the repository and be rebuilt.

## The two files that matter

- `packages/core/src/layout/paragraph-indent.ts` — reads `w:ind` and swaps the physical
  sides for a right-to-left paragraph: `w:left`/`w:start` is the LEADING indent, which in
  RTL is the right margin. This part is correct.
- `packages/core/src/layout/list-indent-merge.ts` — merges the numbering level, the style
  chain and the paragraph's own properties into one effective indent. It decides whether to
  take a tier's value with `statesLeft`/`statesRight`, and those check which ATTRIBUTE
  SPELLING the tier states (`left`/`start` versus `right`/`end`) rather than which physical
  side that spelling resolves to for the paragraph's direction.

## Why that leaves the marker outside the column

A Word list style states the indent as `w:left` (the logical start). For a right-to-left
paragraph:

- the physical left side is the trailing one, so `statesLeft(tier, rtl)` asks for a
  `w:right`/`w:end` attribute, which the style does not state — correct, no left inset;
- the physical right side is the leading one, so `statesRight(tier, rtl)` asks for
  `w:left`/`w:start` and does find it — but the value it then takes is
  `inheritedIndent.right`, which `paragraphIndent` has already swapped to the physical
  right. That path is right, and it is where the two files disagree about what the
  presence check means, so the merged result loses the style's indent for RTL paragraphs
  while keeping it for LTR ones. Measured on a fixture whose list indent comes only from
  the style: the LTR paragraph is inset 24px, the RTL one is inset 0.

## The fix to make

Resolve the presence check the same way `paragraph-indent.ts` resolves the value: a tier
"states the leading indent" when it states `left` or `start`, and that means the physical
RIGHT for a right-to-left paragraph; a tier "states the trailing indent" when it states
`right` or `end`, which means the physical LEFT there. Then the merged indent for an RTL
list paragraph carries the style's indent on the right, the marker has room inside the
column, and nothing about the document changes.

## Rebuilding

- `packages/core/package.json` builds with `tsup` plus two repository scripts
  (`build-core-declarations.mjs`, `build-core-styles.mjs`), and a sibling check that
  expects the other packages to be built first.
- The practical route is a shallow sparse checkout of the repository, install only what
  `packages/core` needs, run `tsup`, and drop the produced `dist` over the copy in
  `web/node_modules/@docx-editor.dev/core/dist`. Keep the patch as a file in this
  repository (`engine/` directory) with the version it applies to, so a dependency bump
  cannot silently drop it.
- Prove it the way the last fix was proven: the marker geometry measurement (marker inside
  the column, text indented by the hanging indent) plus a screenshot, and the document
  identity test must still pass.

## Measured, after the rebuild (correcting the note above)

The rebuild works: the exact 2.45.1 tag builds with its own tsup config and the app runs
against it. It also settles the diagnosis, and the first note in this file was wrong.

Instrumented values for an Arabic list paragraph in `test/fixtures/rtl-lists.docx`:

- the merged indent is `left 0, right 18pt, hanging 18pt`, which is what Word means;
- the column is 432pt wide and the paragraph box 414pt, so the box is inset by exactly the
  hanging indent;
- the marker is placed at 426.94pt, inside the column and outside the box: the hanging
  slot, which is where Word puts it.

LibreOffice on the same file puts the bullet's right edge at 526.6pt and the text's at
503.9pt: the same structure, a bullet at the margin with the text indented by the hang. So
the engine's list layout is already correct for this document and the rebuild does not
change it.

The reported defect does not reproduce on this fixture. The remaining difference from Word
here is the size of the gap (18pt against 22.7pt), not the side and not a centimetre.
Reproducing it needs the document it was seen in, or its list formatting: the indent values
on the paragraph, the style and the numbering level, and whether the list is RTL through
`w:bidi` or through the numbering itself.

## The document it was actually seen in (reproduced)

`test/fixtures/ar-report-real.docx` reproduces it. Its list paragraphs are `List Bullet`
with `w:bidi`, `w:jc="right"`, RTL runs and no direct `w:ind`, so the indent comes from the
numbering level.

What the two renderers do with that file:

- LibreOffice: the text sits at the physical left and the bullet sits immediately to its
  left, next to the words.
- Warqly: the text sits at the physical left, and the bullet is painted at the right edge of
  the paragraph box, at the hanging slot, with nothing under it.

Measured in the app: paragraph box `[-224,328]`, marker `[345,352]`, first run `[101,140]`.
The marker is 17px past the box's right edge while the text starts 200px to the left.

Why: `w:jc="right"` on a right-to-left paragraph aligns the text at the trailing edge, which
is the physical left, so the line moves there. The marker's slot is computed from the
paragraph's indents only, and the alignment shift that would carry it along
(`listMarkerAlignShift`) returns zero for a right-to-left paragraph by design.

What was tried and did not work: letting that shift apply in both directions and subtracting
it in the right-to-left branch, with the shift passed separately from the cell origin. The
marker did not move, because the alignment offset for this paragraph is zero at the point
the marker is published. The patch was reverted rather than shipped.

Where to look next: the first line's own start rather than the paragraph's alignment field.
The line record knows where the text actually began; the marker should be placed relative to
that when the paragraph is right-to-left and its alignment moved the line away from the
hanging slot.
