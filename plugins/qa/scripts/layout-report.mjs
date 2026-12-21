// Keep the console bounded even on a long list of identical broken rows.
function describe(v) {
  if (v.kind === 'label-off-center' || v.deltaY !== undefined) {
    const anchor = v.kind === 'label-off-center' ? `boxCenterY=${v.boxCenterY}` : `graphicCenterY=${v.graphicCenterY}`;
    return `${v.target} "${v.label}" deltaY=${v.deltaY > 0 ? '+' : ''}${v.deltaY}px (${anchor}, textCenterY=${v.textCenterY}, ${v.diagnosis})`;
  }
  if (v.kind === 'stranded-word') return `stranded-word ${v.target} "${v.word}" sits alone on the last line. Try text-wrap: balance or adjust the heading width or type size.`;
  if (v.other) return `${v.kind} ${v.target} "${v.label}" overlaps ${v.other} "${v.otherLabel}" (${v.overlapX}x${v.overlapY}px)`;
  if (v.kind === 'fixed-in-contain') return `fixed-in-contain ${v.target} inside ${v.container} (contain: ${v.contain})`;
  if (v.kind === 'occluded') return `occluded ${v.target} "${v.label}" blocked by ${v.blocker}`;
  const container = v.container ? ' inside ' + v.container : '';
  return `${v.kind} ${v.target} "${v.label}"${container} (${v.px}px)`;
}

export function layoutFailures(row, matrix) {
  const {textFit, inlineAlignment, controlFit, overflow, viewport, locale} = row;
  const messages = [];
  for (const [name, result] of [['Text fit', textFit], ['Inline icon alignment', inlineAlignment], ['Control fit', controlFit]]) {
    if (!result?.violations.length) continue;
    const total = result.violations.length + (result.omittedOverlaps || 0);
    const details = result.violations.slice(0, 5).map(describe).join(' | ');
    const scope = result === inlineAlignment ? `(${total}/${result.checked}):` : matrix ? '' : `[${locale || 'default'} ${viewport}]`;
    messages.push(`${name} failed${scope ? ' ' + scope : ''} ${details}${total > 5 ? ' (+' + (total - 5) + ' more)' : ''}`);
  }
  const gap = row.verticalGap;
  if (gap && (gap.px < 0 || gap.px > gap.maxPx)) {
    messages.push(`Vertical gap from ${gap.from} to ${gap.to} is ${gap.px}px, expected 0..${gap.maxPx}px`);
  }
  if (overflow.length) messages.push(`Viewport overflow: ${overflow.join(', ')}`);
  return messages;
}
