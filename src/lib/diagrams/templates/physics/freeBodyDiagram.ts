import type { DiagramTemplateDefinition } from '../../types';
import { makeNode, makePrimitive } from '../../geometry';

// Free-body force diagram for a block pulled across a rough surface (GCSE and A-Level Physics, all boards).
const freeBodyDiagram: DiagramTemplateDefinition<Record<string, never>> = {
  id: 'free-body-diagram',
  category: 'forces',
  promptBlurb: 'Labelled free-body force diagram of a block (no params): weight, normal reaction, friction and driving force as arrows. The student types the labels for the blanked forces.',
  paramDocs: 'no stringParams needed',
  blankablePartIds: ['weight', 'normal-reaction', 'friction', 'driving-force'],
  blankableSlotIds: [],
  blankableConnectionKeys: [],
  parseParams: () => ({}),
  build: () => {
    const arrow = (x1: number, y1: number, x2: number, y2: number, hx: number, hy: number) => [
      makePrimitive({ kind: 'line', x1, y1, x2, y2, stroke: 'currentColor', strokeWidth: 1.2 }),
      makePrimitive({ kind: 'line', x1: x2, y1: y2, x2: x2 + hx, y2: y2 + hy, stroke: 'currentColor', strokeWidth: 1.2 }),
    ];
    const primitives = [
      makePrimitive({ kind: 'rect', x: 40, y: 40, width: 20, height: 20, fill: '#e2e8f0', stroke: 'currentColor', strokeWidth: 0.8 }),
      // weight (down)
      ...arrow(50, 60, 50, 88, -3, -4),
      // normal reaction (up)
      ...arrow(50, 40, 50, 12, -3, 4),
      // driving force (right)
      ...arrow(60, 50, 90, 50, -4, -3),
      // friction (left)
      ...arrow(40, 50, 12, 50, 4, -3),
    ];
    const nodes = [
      makeNode({ id: 'weight', x: 58, y: 92, correctLabel: 'Weight', acceptableLabels: ['weight force', 'gravity', 'gravitational force'] }),
      makeNode({ id: 'normal-reaction', x: 68, y: 8, correctLabel: 'Normal reaction', acceptableLabels: ['normal contact force', 'normal force', 'reaction force'] }),
      makeNode({ id: 'friction', x: 20, y: 42, correctLabel: 'Friction', acceptableLabels: ['frictional force', 'resistance'] }),
      makeNode({ id: 'driving-force', x: 80, y: 42, correctLabel: 'Driving force', acceptableLabels: ['applied force', 'pulling force', 'thrust'] }),
    ];
    return { title: 'Free-body force diagram', primitives, nodes, connections: [], slots: [], labelBank: [] };
  },
};

export const FREE_BODY_DIAGRAM_TEMPLATES = [freeBodyDiagram];
