import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Reflux apparatus with a vertical condenser over a round-bottomed flask (GCSE and A-Level Chemistry, OCR).
const refluxDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'reflux-diagram',
  category: 'apparatus',
  promptBlurb: 'Labelled reflux apparatus (no params): a round-bottomed flask heated under a vertical condenser. The student types the labels for the blanked parts: flask, condenser, heat source.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['flask', 'condenser', 'heat-source'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 36, y: 14, width: 20, height: 46, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 42, y: 18, width: 8, height: 38, fill: '#e0f2fe', stroke: 'currentColor', strokeWidth: 0.4 }),
      makePrimitive({ kind: 'line', x1: 46, y1: 60, x2: 46, y2: 66, stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'circle', cx: 46, cy: 78, r: 12, fill: 'none', stroke: 'currentColor', strokeWidth: 0.8 }),
      makePrimitive({ kind: 'rect', x: 32, y: 90, width: 28, height: 6, fill: '#fca5a5', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'flask', x: 12, y: 78, correctLabel: 'Flask', acceptableLabels: ['round-bottomed flask', 'round bottom flask', 'reaction flask'] }),
      makeNode({ id: 'condenser', x: 84, y: 30, correctLabel: 'Condenser', acceptableLabels: ['vertical condenser', 'reflux condenser', 'liebig condenser'] }),
      makeNode({ id: 'heat-source', x: 14, y: 94, correctLabel: 'Heat source', acceptableLabels: ['heating mantle', 'heat', 'water bath', 'bunsen burner'] }),
    ];
    return { title: 'Reflux apparatus', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const REFLUX_DIAGRAM_TEMPLATES = [refluxDiagram];
