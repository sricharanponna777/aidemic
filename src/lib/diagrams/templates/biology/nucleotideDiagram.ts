import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Structure of a DNA nucleotide (GCSE and A-Level Biology, OCR).
const nucleotideDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'nucleotide-diagram',
  category: 'cell',
  promptBlurb: 'Labelled DNA nucleotide (no params): a phosphate group, a pentose sugar and a base. The student types the labels for the blanked parts: phosphate, sugar, base.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['phosphate', 'sugar', 'base'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'line', x1: 30, y1: 30, x2: 50, y2: 55, stroke: 'currentColor', strokeWidth: 1.2 }),
      makePrimitive({ kind: 'line', x1: 59, y1: 55, x2: 72, y2: 50, stroke: 'currentColor', strokeWidth: 1.2 }),
      makePrimitive({ kind: 'circle', cx: 30, cy: 30, r: 8, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 50, cy: 55, r: 9, fill: '#bfdbfe', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 72, y: 45, width: 14, height: 10, fill: '#fbcfe8', stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'phosphate', x: 14, y: 16, correctLabel: 'Phosphate', acceptableLabels: ['phosphate group', 'phosphate molecule', 'pi'] }),
      makeNode({ id: 'sugar', x: 50, y: 78, correctLabel: 'Pentose sugar', acceptableLabels: ['sugar', 'deoxyribose', 'deoxyribose sugar', 'five-carbon sugar'] }),
      makeNode({ id: 'base', x: 86, y: 36, correctLabel: 'Base', acceptableLabels: ['nitrogenous base', 'nitrogen base', 'organic base'] }),
    ];
    return { title: 'DNA nucleotide', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const NUCLEOTIDE_DIAGRAM_TEMPLATES = [nucleotideDiagram];
