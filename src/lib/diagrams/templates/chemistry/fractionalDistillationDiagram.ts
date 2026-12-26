import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Fractionating column for crude oil (GCSE and A-Level Chemistry, all boards).
const fractionalDistillationDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'fractional-distillation-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled fractionating column for crude oil (no params). The student types the labels for the blanked parts: fractionating column, trays, gases, bitumen.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['column', 'trays', 'gases', 'bitumen'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 30, y: 10, width: 40, height: 80, fill: 'none', stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'line', x1: 30, y1: 25, x2: 70, y2: 25, stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 30, y1: 40, x2: 70, y2: 40, stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 30, y1: 55, x2: 70, y2: 55, stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 30, y1: 70, x2: 70, y2: 70, stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 20, y1: 88, x2: 30, y2: 88, stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'column', x: 14, y: 14, correctLabel: 'Fractionating column', acceptableLabels: ['column', 'fractionating column', 'fractional distillation column', 'tower'] }),
      makeNode({ id: 'trays', x: 84, y: 30, correctLabel: 'Trays', acceptableLabels: ['tray', 'shelves', 'plates'] }),
      makeNode({ id: 'gases', x: 84, y: 12, correctLabel: 'Gases', acceptableLabels: ['gas', 'refinery gases', 'vapours'] }),
      makeNode({ id: 'bitumen', x: 84, y: 86, correctLabel: 'Bitumen', acceptableLabels: ['bitumen residue', 'residue'] }),
    ];
    return { title: 'Fractional distillation of crude oil', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const FRACTIONAL_DISTILLATION_DIAGRAM_TEMPLATES = [fractionalDistillationDiagram];
