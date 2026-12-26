import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Paper chromatography set-up (GCSE and A-Level Chemistry, OCR).
const chromatographyDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'chromatography-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled paper chromatography set-up (no params): chromatography paper dipped in solvent in a beaker. The student types the labels for the blanked parts: chromatography paper, pencil baseline, solvent front, solvent.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['paper', 'baseline', 'solvent-front', 'solvent'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 36, y: 10, width: 28, height: 76, fill: '#f8fafc', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 36, y1: 18, x2: 64, y2: 18, stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 36, y1: 74, x2: 64, y2: 74, stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'circle', cx: 44, cy: 74, r: 1.5, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'circle', cx: 56, cy: 74, r: 1.5, fill: 'currentColor', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'rect', x: 20, y: 80, width: 60, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 20, y: 86, width: 60, height: 8, fill: '#bae6fd', stroke: 'none', strokeWidth: 0 }),
    ];
    const nodes = [
      makeNode({ id: 'paper', x: 14, y: 40, correctLabel: 'Chromatography paper', acceptableLabels: ['paper', 'chromatogram', 'filter paper'] }),
      makeNode({ id: 'baseline', x: 14, y: 66, correctLabel: 'Pencil baseline', acceptableLabels: ['baseline', 'pencil line', 'origin line'] }),
      makeNode({ id: 'solvent-front', x: 80, y: 18, correctLabel: 'Solvent front', acceptableLabels: ['solvent line', 'solvent front line'] }),
      makeNode({ id: 'solvent', x: 88, y: 90, correctLabel: 'Solvent', acceptableLabels: ['solvent liquid', 'mobile phase', 'eluent'] }),
    ];
    return { title: 'Paper chromatography', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const CHROMATOGRAPHY_DIAGRAM_TEMPLATES = [chromatographyDiagram];
