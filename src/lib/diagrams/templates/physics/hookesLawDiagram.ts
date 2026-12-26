import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Spring extension apparatus for Hooke's law (GCSE and A-Level Physics, OCR).
const hookesLawDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'hookes-law-diagram',
  category: 'forces',
  promptBlurb: "Labelled spring extension apparatus for Hooke's law (no params): a spring hung from a support with a ruler beside it and a mass on the end. The student types the labels for the blanked parts: spring, load, ruler.",
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['spring', 'load', 'ruler'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 8, y: 6, width: 44, height: 3, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'path', d: 'M 30 9 L 26 13 L 34 17 L 26 21 L 34 25 L 26 29 L 34 33 L 26 37 L 34 41 L 30 45', fill: 'none', stroke: 'currentColor', strokeWidth: 0.9 }),
      makePrimitive({ kind: 'line', x1: 30, y1: 45, x2: 30, y2: 54, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 22, y: 54, width: 16, height: 10, fill: '#e2e8f0', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 60, y: 10, width: 6, height: 60, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'spring', x: 14, y: 26, correctLabel: 'Spring', acceptableLabels: ['coil spring', 'helical spring'] }),
      makeNode({ id: 'load', x: 48, y: 60, correctLabel: 'Load', acceptableLabels: ['masses', 'mass', 'weight', 'slotted masses'] }),
      makeNode({ id: 'ruler', x: 74, y: 12, correctLabel: 'Ruler', acceptableLabels: ['metre rule', 'scale', 'measuring scale'] }),
    ];
    return { title: "Hooke's law apparatus", primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const HOOKES_LAW_DIAGRAM_TEMPLATES = [hookesLawDiagram];
