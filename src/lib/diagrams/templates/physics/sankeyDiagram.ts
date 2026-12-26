import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Sankey diagram of energy transfer (GCSE and A-Level Physics, all boards).
const sankeyDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'sankey-diagram',
  category: 'energy',
  promptBlurb: 'Labelled Sankey diagram of energy transfer (no params): an input energy store splitting into useful output and wasted energy. The student types the labels for the blanked parts: input energy, useful output, wasted energy.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['input', 'useful', 'wasted'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const primitives = [
      makePrimitive({ kind: 'rect', x: 8, y: 30, width: 16, height: 40, fill: '#fde68a', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'path', d: 'M 24 30 L 44 26 L 44 44 L 24 44 Z', fill: '#bbf7d0', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'path', d: 'M 24 44 L 44 52 L 44 74 L 24 70 Z', fill: '#fecaca', stroke: 'none', strokeWidth: 0 }),
      makePrimitive({ kind: 'rect', x: 44, y: 26, width: 40, height: 18, fill: '#4ade80', stroke: 'currentColor', strokeWidth: 0.6 }),
      makePrimitive({ kind: 'rect', x: 44, y: 52, width: 40, height: 22, fill: '#f87171', stroke: 'currentColor', strokeWidth: 0.6 }),
    ];
    const nodes = [
      makeNode({ id: 'input', x: 16, y: 24, correctLabel: 'Input energy', acceptableLabels: ['input', 'energy in', 'total energy input'] }),
      makeNode({ id: 'useful', x: 64, y: 18, correctLabel: 'Useful output', acceptableLabels: ['useful energy', 'useful energy output', 'energy out'] }),
      makeNode({ id: 'wasted', x: 64, y: 82, correctLabel: 'Wasted energy', acceptableLabels: ['wasted', 'waste energy', 'wasted output', 'thermal energy'] }),
    ];
    return { title: 'Sankey diagram of energy transfer', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const SANKEY_DIAGRAM_TEMPLATES = [sankeyDiagram];
