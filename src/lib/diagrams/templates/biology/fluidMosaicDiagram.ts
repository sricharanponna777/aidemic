import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Fluid mosaic model of the cell surface membrane (GCSE and A-Level Biology, OCR).
const fluidMosaicDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'fluid-mosaic-diagram',
  category: 'cell',
  promptBlurb: 'Labelled fluid mosaic model of a cell membrane (no params): a phospholipid bilayer with a protein. The student types the labels for the blanked parts: phospholipid head, phospholipid tail, protein.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['phospholipid-head', 'phospholipid-tail', 'protein'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const xs = Array.from({ length: 11 }, (_, i) => 8 + i * 8);
    const primitives = [
      ...xs.map((x) => makePrimitive({ kind: 'line', x1: x, y1: 43, x2: x, y2: 57, stroke: 'currentColor', strokeWidth: 0.8 })),
      ...xs.map((x) => makePrimitive({ kind: 'circle', cx: x, cy: 40, r: 2.5, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.5 })),
      ...xs.map((x) => makePrimitive({ kind: 'circle', cx: x, cy: 60, r: 2.5, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.5 })),
      makePrimitive({ kind: 'rect', x: 64, y: 34, width: 8, height: 12, fill: '#fca5a5', stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'phospholipid-head', x: 50, y: 24, correctLabel: 'Phospholipid head', acceptableLabels: ['head', 'hydrophilic head', 'phosphate head'] }),
      makeNode({ id: 'phospholipid-tail', x: 40, y: 80, correctLabel: 'Phospholipid tail', acceptableLabels: ['tail', 'hydrophobic tail', 'fatty acid tail', 'fatty acid'] }),
      makeNode({ id: 'protein', x: 84, y: 80, correctLabel: 'Protein', acceptableLabels: ['proteins', 'protein molecule', 'channel protein'] }),
    ];
    return { title: 'Fluid mosaic model of the cell membrane', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const FLUID_MOSAIC_DIAGRAM_TEMPLATES = [fluidMosaicDiagram];
