import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Antibody structure binding an antigen (GCSE and A-Level Biology, all boards).
const antibodyDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'antibody-diagram',
  category: 'cell',
  promptBlurb: 'Labelled antibody with an antigen fitting its binding site (no params). The student types the labels for the blanked parts: antigen, antigen-binding site, constant region.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['antigen', 'binding-site', 'constant-region'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'line', x1: 50, y1: 80, x2: 50, y2: 56, stroke: 'currentColor', strokeWidth: 3 }),
      makePrimitive({ kind: 'line', x1: 50, y1: 56, x2: 30, y2: 30, stroke: 'currentColor', strokeWidth: 3 }),
      makePrimitive({ kind: 'line', x1: 50, y1: 56, x2: 70, y2: 30, stroke: 'currentColor', strokeWidth: 3 }),
      makePrimitive({ kind: 'circle', cx: 30, cy: 30, r: 6, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'circle', cx: 70, cy: 30, r: 6, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'circle', cx: 30, cy: 16, r: 6, fill: '#f472b6', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'antigen', x: 10, y: 14, correctLabel: 'Antigen', acceptableLabels: ['antigen', 'foreign molecule'] }),
      makeNode({ id: 'binding-site', x: 12, y: 40, correctLabel: 'Binding site', acceptableLabels: ['antigen binding site', 'antigen-binding site', 'variable region', 'active site'] }),
      makeNode({ id: 'constant-region', x: 50, y: 90, correctLabel: 'Constant region', acceptableLabels: ['constant region', 'stem', 'fc region'] }),
    ];
    return { title: 'Antibody', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const ANTIBODY_DIAGRAM_TEMPLATES = [antibodyDiagram];
