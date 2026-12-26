import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Mitochondrion ultrastructure (GCSE and A-Level Biology, all boards).
const mitochondrionDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'mitochondrion-diagram',
  category: 'cell',
  promptBlurb: 'Labelled mitochondrion (no params). The student types the labels for the blanked parts: outer membrane, inner membrane, cristae, matrix.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['outer-membrane', 'inner-membrane', 'cristae', 'matrix'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 50, rx: 38, ry: 20, fill: '#fed7aa', stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 50, rx: 34, ry: 16, fill: '#fff7ed', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'line', x1: 28, y1: 44, x2: 44, y2: 44, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 56, y1: 50, x2: 72, y2: 50, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'line', x1: 28, y1: 56, x2: 44, y2: 56, stroke: 'currentColor', strokeWidth: 0.8 }),
    ];
    const nodes = [
      makeNode({ id: 'outer-membrane', x: 16, y: 20, correctLabel: 'Outer membrane', acceptableLabels: ['outer membrane', 'membrane'] }),
      makeNode({ id: 'inner-membrane', x: 84, y: 20, correctLabel: 'Inner membrane', acceptableLabels: ['inner membrane'] }),
      makeNode({ id: 'cristae', x: 50, y: 84, correctLabel: 'Cristae', acceptableLabels: ['crista', 'cristae folds', 'folds'] }),
      makeNode({ id: 'matrix', x: 80, y: 80, correctLabel: 'Matrix', acceptableLabels: ['mitochondrial matrix', 'matrix fluid'] }),
    ];
    return { title: 'Mitochondrion', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const MITOCHONDRION_DIAGRAM_TEMPLATES = [mitochondrionDiagram];
