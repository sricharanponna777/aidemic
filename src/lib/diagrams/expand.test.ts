import { describe, expect, it } from 'vitest';
import type { DiagramNode, DiagramPrimitive, DiagramSpec, DiagramSubmission, DiagramTemplateSelection } from '@/types';
import { expandDiagramTemplate } from './expand';
import { listDiagramTemplateIds } from './registry';
import { markDiagramAnswer } from '../diagramMarking';

const sel = (templateId: string, stringParams: [string, string][], listParams: [string, string[]][] = []): DiagramTemplateSelection => ({
  templateId,
  stringParams: stringParams.map(([key, value]) => ({ key, value })),
  numberParams: [],
  listParams: listParams.map(([key, values]) => ({ key, values })),
});

// A known-good parameter bag for every registered template. The "every registered id is covered"
// test below fails if a new template is added without an entry here — forcing this regression guard
// to stay complete.
const SAMPLE_PARAMS: Record<string, [string, string][]> = {
  'bonding-ionic': [['compoundId', 'nacl']],
  'bonding-covalent': [['moleculeId', 'h2o']],
  'atomic-structure': [['elementId', 'na']],
  'cell-diagram': [['cellType', 'animal']],
  'organ-diagram': [['organId', 'heart']],
  'apparatus-diagram': [['apparatusId', 'filtration']],
  'ray-diagram-lens': [['opticsType', 'converging-lens'], ['objectDistanceCategory', 'beyond-2f']],
  'ray-diagram-mirror': [['opticsType', 'concave-mirror'], ['objectDistanceCategory', 'between-f-and-2f']],
  'circuit-diagram': [['circuitId', 'series-lamp']],
  'wave-diagram': [['waveType', 'transverse']],
  'eye-diagram': [],
  'neurone-diagram': [],
  'alveolus-diagram': [],
  'leaf-diagram': [],
  'distillation-diagram': [],
  'electrolysis-diagram': [],
  'galvanic-cell-diagram': [],
  'transformer-diagram': [],
  'motor-diagram': [],
  'magnetic-field-diagram': [],
  'light-microscope-diagram': [],
  'mitochondrion-diagram': [],
  'chloroplast-diagram': [],
  'antibody-diagram': [],
  'fractional-distillation-diagram': [],
  'titration-diagram': [],
  'energy-profile-diagram': [['energyType', 'exothermic']],
  'sankey-diagram': [],
  'radiation-absorption-diagram': [],
  'free-body-diagram': [],
  'villus-diagram': [],
  'flower-diagram': [],
  'nucleotide-diagram': [],
  'fluid-mosaic-diagram': [],
  'chromatography-diagram': [],
  'reflux-diagram': [],
  'haber-process-diagram': [],
  'hookes-law-diagram': [],
  'induction-diagram': [],
  'pendulum-diagram': [],
};

const featureCount = (spec: DiagramSpec): number =>
  spec.nodes.filter((n) => !n.given && n.role === 'label').length +
  spec.connections.filter((c) => !c.given).length +
  spec.slots.filter((s) => !s.given).length;

/** The fully-correct submission for a blanked spec: every blank node's correctLabel, every missing
 * connection, every blank slot's correctOption. */
const perfectSubmission = (spec: DiagramSpec): DiagramSubmission => ({
  labels: spec.nodes.filter((n) => !n.given && n.role === 'label').map((n) => ({ nodeId: n.id, label: n.correctLabel })),
  connections: spec.connections.filter((c) => !c.given).map((c) => ({ from: c.from, to: c.to })),
  slots: spec.slots.filter((s) => !s.given).map((s) => ({ slotId: s.id, optionId: s.correctOption })),
});

describe('diagram template registry', () => {
  it('has a sample parameter bag for every registered template', () => {
    for (const id of listDiagramTemplateIds()) {
      expect(SAMPLE_PARAMS, `missing SAMPLE_PARAMS entry for "${id}"`).toHaveProperty(id);
    }
  });

  // Blank-everything (empty blank* lists trigger the documented "blank all of that kind" fallback).
  for (const id of listDiagramTemplateIds()) {
    it(`expands "${id}" into an answerable, self-consistent diagram`, () => {
      const params = SAMPLE_PARAMS[id] ?? [];
      const spec = expandDiagramTemplate(sel(id, params));
      expect(spec, `"${id}" failed to expand`).not.toBeNull();
      if (!spec) return;

      expect(spec.title.length).toBeGreaterThan(0);
      const features = featureCount(spec);
      expect(features, `"${id}" produced no gradeable features`).toBeGreaterThan(0);

      // A perfect submission must earn full marks — proves the built geometry and the marker agree
      // (correctLabels are answerable, slot correctOptions are valid palette ids, etc.).
      const result = markDiagramAnswer(spec, perfectSubmission(spec), features);
      expect(result.marksAwarded, `"${id}" perfect answer did not score full marks`).toBe(features);
      expect(result.maxMarks).toBe(features);
    });
  }
});

// Label clearance: a label box must sit on the canvas, clear of every drawn shape, and clear of every other label.
// The box size is an estimate (the page wraps long labels), kept deliberately generous.
const CHAR_WIDTH = 1.7;
const MAX_LABEL_WIDTH = 24;
const LINE_HEIGHT = 6;
const CLEARANCE = 1;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const labelBox = (node: DiagramNode): Box => {
  const textWidth = node.correctLabel.length * CHAR_WIDTH;
  const width = Math.min(MAX_LABEL_WIDTH, textWidth) + 2;
  const lines = Math.ceil(textWidth / MAX_LABEL_WIDTH);
  const height = lines * LINE_HEIGHT;
  return { x0: node.x - width / 2, x1: node.x + width / 2, y0: node.y - height / 2, y1: node.y + height / 2 };
};

const growBox = (b: Box, by: number): Box => ({ x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by });

const boxesOverlap = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const circleHitsBox = (b: Box, cx: number, cy: number, r: number): boolean => {
  const dx = cx - clamp(cx, b.x0, b.x1);
  const dy = cy - clamp(cy, b.y0, b.y1);
  return dx * dx + dy * dy < r * r;
};

// Scale the ellipse to a unit circle, then test the nearest point of the box to its centre.
const ellipseHitsBox = (b: Box, cx: number, cy: number, rx: number, ry: number): boolean => {
  const nx = clamp(cx, b.x0, b.x1);
  const ny = clamp(cy, b.y0, b.y1);
  const u = (nx - cx) / rx;
  const v = (ny - cy) / ry;
  return u * u + v * v < 1;
};

const segmentHitsBox = (b: Box, x1: number, y1: number, x2: number, y2: number): boolean => {
  for (let i = 0; i <= 50; i++) {
    const t = i / 50;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return true;
  }
  return false;
};

const primitiveHitsBox = (box: Box, p: DiagramPrimitive): boolean => {
  const b = growBox(box, CLEARANCE);
  switch (p.kind) {
    case 'rect':
      return boxesOverlap(b, { x0: p.x, y0: p.y, x1: p.x + p.width, y1: p.y + p.height });
    case 'circle':
      return circleHitsBox(b, p.cx, p.cy, p.r);
    case 'ellipse':
      return ellipseHitsBox(b, p.cx, p.cy, p.rx, p.ry);
    case 'line':
      return segmentHitsBox(b, p.x1, p.y1, p.x2, p.y2);
    default:
      // Paths and text are not checked geometrically: no template draws a label as a path.
      return false;
  }
};

describe('label clearance', () => {
  for (const id of listDiagramTemplateIds()) {
    it(`keeps every label on the canvas, clear of the drawing and of other labels in "${id}"`, () => {
      const spec = expandDiagramTemplate(sel(id, SAMPLE_PARAMS[id] ?? []));
      expect(spec).not.toBeNull();
      if (!spec) return;

      const labels = spec.nodes.filter((n) => n.role === 'label');
      const problems: string[] = [];
      const boxes = labels.map((node) => ({ label: node.correctLabel, box: labelBox(node) }));

      for (const { label, box } of boxes) {
        if (box.x0 < 0 || box.y0 < 0 || box.x1 > 100 || box.y1 > 100) problems.push(`"${label}" runs off the canvas`);
        for (const p of spec.primitives) {
          if (primitiveHitsBox(box, p)) problems.push(`"${label}" touches a ${p.kind} in the drawing`);
        }
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          if (boxesOverlap(growBox(boxes[i].box, CLEARANCE / 2), growBox(boxes[j].box, CLEARANCE / 2))) {
            problems.push(`"${boxes[i].label}" overlaps "${boxes[j].label}"`);
          }
        }
      }

      expect(problems).toEqual([]);
    });
  }
});

describe('expandDiagramTemplate blanking', () => {
  it('respects a specific requested blankPartId (partial match)', () => {
    const spec = expandDiagramTemplate(sel('cell-diagram', [['cellType', 'animal']], [['blankPartIds', ['nucleus']]]));
    expect(spec).not.toBeNull();
    const blanks = spec!.nodes.filter((n) => !n.given);
    expect(blanks).toHaveLength(1);
    expect(blanks[0].id).toBe('nucleus');
  });

  it('falls back to blanking everything when no requested id matches', () => {
    const spec = expandDiagramTemplate(sel('cell-diagram', [['cellType', 'animal']], [['blankPartIds', ['does-not-exist']]]));
    expect(spec).not.toBeNull();
    const labelNodes = spec!.nodes.filter((n) => n.role === 'label');
    expect(labelNodes.every((n) => !n.given)).toBe(true);
  });

  it('returns null for an unknown templateId', () => {
    expect(expandDiagramTemplate(sel('no-such-template', []))).toBeNull();
  });

  it('returns null for invalid params', () => {
    expect(expandDiagramTemplate(sel('cell-diagram', [['cellType', 'not-a-cell']]))).toBeNull();
  });

  it('marks a covalent bond full marks even when the dot and cross are swapped', () => {
    const spec = expandDiagramTemplate(sel('bonding-covalent', [['moleculeId', 'h2']]))!;
    const dotSlot = spec.slots.find((s) => s.correctOption === 'dot')!;
    const crossSlot = spec.slots.find((s) => s.correctOption === 'cross')!;
    // deliberately swap: place a cross where a dot is "expected" and vice-versa.
    const swapped = { labels: [], connections: [], slots: [
      { slotId: dotSlot.id, optionId: 'cross' },
      { slotId: crossSlot.id, optionId: 'dot' },
    ] };
    const result = markDiagramAnswer(spec, swapped, 2);
    expect(result.marksAwarded).toBe(2);
  });
});
