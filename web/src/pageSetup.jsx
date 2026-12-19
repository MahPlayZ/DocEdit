/*
 * Page setup: paper size, orientation and margins.
 *
 * Everything here is written into the document's own section properties, through the editor's
 * `setPageSetup` command, so the page a reader sees here is the page Word sees.
 */

import React, { useMemo, useState } from 'react';

/** Paper sizes in twips, portrait. */
const PAPERS = [
  { id: 'a4', width: 11906, height: 16838 },
  { id: 'letter', width: 12240, height: 15840 },
  { id: 'legal', width: 12240, height: 20160 },
  { id: 'a5', width: 8391, height: 11906 },
  { id: 'b5', width: 9979, height: 14175 },
];

/** Twips per centimetre, for the margin fields. */
const TWIPS_PER_CM = 566.929;

const toCm = (twips) => (twips / TWIPS_PER_CM).toFixed(2);
const toTwips = (cm) => Math.round(Number(cm) * TWIPS_PER_CM);

/** The preset a setup matches, so a document made in Word opens on its own paper. */
function paperOf(setup) {
  if (!setup) return 'a4';
  const short = Math.min(setup.pageWidthTwips, setup.pageHeightTwips);
  const long = Math.max(setup.pageWidthTwips, setup.pageHeightTwips);
  const found = PAPERS.find(
    (paper) => Math.abs(paper.width - short) < 60 && Math.abs(paper.height - long) < 60
  );
  return found ? found.id : 'a4';
}

export function PageSetup({ t, dir, setup, onApply, onClose }) {
  const [paper, setPaper] = useState(() => paperOf(setup));
  const [landscape, setLandscape] = useState(() => (setup ? setup.orientation === 'landscape' : false));
  /* Which sections the change lands in. The section the cursor is in is the safe default: a
     document with deliberate per-section layout must not be flattened by a dialog. */
  const [scope, setScope] = useState('section');
  const [margins, setMargins] = useState(() => ({
    top: setup ? toCm(setup.marginsTwips.top) : '2.54',
    right: setup ? toCm(setup.marginsTwips.right) : '2.54',
    bottom: setup ? toCm(setup.marginsTwips.bottom) : '2.54',
    left: setup ? toCm(setup.marginsTwips.left) : '2.54',
  }));
  /* A margin the reader did not touch keeps the twips it already had: showing it in centimetres
     and converting it back would move it by a few twips for no reason of the reader's. */
  const untouched = useMemo(
    () =>
      setup
        ? {
            top: toCm(setup.marginsTwips.top),
            right: toCm(setup.marginsTwips.right),
            bottom: toCm(setup.marginsTwips.bottom),
            left: toCm(setup.marginsTwips.left),
          }
        : null,
    [setup]
  );

  const size = useMemo(() => {
    const chosen = PAPERS.find((item) => item.id === paper) || PAPERS[0];
    return landscape
      ? { width: chosen.height, height: chosen.width }
      : { width: chosen.width, height: chosen.height };
  }, [paper, landscape]);

  const sideTwips = (side) => {
    const shown = margins[side];
    if (untouched && shown === untouched[side]) return setup.marginsTwips[side];
    return toTwips(shown);
  };

  const invalid = ['top', 'right', 'bottom', 'left'].some((side) => {
    const value = Number(margins[side]);
    return !Number.isFinite(value) || value < 0 || value > 10;
  });

  const field = (side) => (
    <label key={side} className="qalam-setup-field">
      <span>{t(`setup.${side}`)}</span>
      <input
        type="number"
        min="0"
        max="10"
        step="0.1"
        value={margins[side]}
        onChange={(event) => setMargins((current) => ({ ...current, [side]: event.target.value }))}
      />
      <span className="qalam-setup-unit">{t('setup.cm')}</span>
    </label>
  );

  return (
    <div className="qalam-modal-backdrop">
      <div className="qalam-modal qalam-setup" dir={dir}>
        <h3>{t('setup.title')}</h3>

        <label className="qalam-setup-row">
          <span>{t('setup.paper')}</span>
          <select value={paper} onChange={(event) => setPaper(event.target.value)}>
            {PAPERS.map((item) => (
              <option key={item.id} value={item.id}>
                {t(`setup.paper.${item.id}`)}
              </option>
            ))}
          </select>
        </label>

        <div className="qalam-setup-row">
          <span>{t('setup.orientation')}</span>
          <div className="qalam-setup-choice">
            <button
              type="button"
              data-active={!landscape || undefined}
              onClick={() => setLandscape(false)}
            >
              {t('setup.portrait')}
            </button>
            <button
              type="button"
              data-active={landscape || undefined}
              onClick={() => setLandscape(true)}
            >
              {t('setup.landscape')}
            </button>
          </div>
        </div>

        <label className="qalam-setup-row">
          <span>{t('setup.scope')}</span>
          <select value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="section">{t('setup.scope.section')}</option>
            <option value="document">{t('setup.scope.document')}</option>
          </select>
        </label>

        <div className="qalam-setup-margins">
          {['top', 'right', 'bottom', 'left'].map(field)}
        </div>

        <p className="qalam-setup-hint">{t('setup.hint')}</p>

        <div className="qalam-modal-actions">
          <button type="button" onClick={onClose}>
            {t('setup.cancel')}
          </button>
          <button
            type="button"
            className="qalam-setup-apply qalam-primary"
            disabled={invalid}
            onClick={() =>
              onApply({
                pageWidth: size.width,
                pageHeight: size.height,
                orientation: landscape ? 'landscape' : 'portrait',
                marginTop: sideTwips('top'),
                marginRight: sideTwips('right'),
                marginBottom: sideTwips('bottom'),
                marginLeft: sideTwips('left'),
                scope,
              })
            }
          >
            {t('setup.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}
