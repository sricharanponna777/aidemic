import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Chloroplast ultrastructure (GCSE and A-Level Biology, all boards).
const chloroplastDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'chloroplast-diagram',
  category: 'cell',
  promptBlurb: 'Labelled chloroplast (no params). The student types the labels for the blanked parts: envelope, grana, stroma.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['envelope', 'grana', 'stroma'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 50, rx: 38, ry: 22, fill: '#dcfce7', stroke: 'currentColor', strokeWidth: 1 }),
      makePrimitive({ kind: 'ellipse', cx: 50, cy: 50, rx: 35, ry: 19, fill: 'none', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 24, y: 42, width: 10, height: 4, fill: '#15803d', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 24, y: 48, width: 10, height: 4, fill: '#15803d', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 42, y: 42, width: 10, height: 4, fill: '#15803d', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 42, y: 48, width: 10, height: 4, fill: '#15803d', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 60, y: 42, width: 10, height: 4, fill: '#15803d', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'rect', x: 60, y: 48, width: 10, height: 4, fill: '#15803d', stroke: 'currentColor', strokeWidth: 0.4 }),
    ];
    const nodes = [
      makeNode({ id: 'envelope', x: 16, y: 16, correctLabel: 'Envelope', acceptableLabels: ['double membrane', 'outer membrane', 'membrane', 'chloroplast envelope'] }),
      makeNode({ id: 'grana', x: 50, y: 88, correctLabel: 'Grana', acceptableLabels: ['granum', 'thylakoid', 'thylakoids', 'thylakoid stack'] }),
      makeNode({ id: 'stroma', x: 82, y: 80, correctLabel: 'Stroma', acceptableLabels: ['stroma fluid', 'fluid'] }),
    ];
    return { title: 'Chloroplast', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const CHLOROPLAST_DIAGRAM_TEMPLATES = [chloroplastDiagram];
