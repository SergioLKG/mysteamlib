import { describe, expect, it } from 'vitest';
import { createWheelGate } from '../src/lib/ui/wheelGate';

const steps = (events: Array<[number, number]>) => {
  const gate = createWheelGate();
  return events.map(([delta, time]) => gate(delta, time)).filter((s) => s !== 0);
};

describe('createWheelGate', () => {
  it('moves once per notch of a mouse wheel', () => {
    expect(steps([[100, 0]])).toEqual([1]);
    expect(steps([[100, 0], [100, 600], [-100, 1200]])).toEqual([1, 1, -1]);
  });

  it('counts a trackpad swipe and its inertia as one gesture', () => {
    const swipe = Array.from({ length: 80 }, (_, i): [number, number] => [Math.max(1, 90 - i * 1.5), i * 16]);
    expect(steps(swipe)).toEqual([1]);
  });

  it('accepts a new push over the inertia of the previous one', () => {
    const inertia = Array.from({ length: 40 }, (_, i): [number, number] => [Math.max(4, 60 - i * 2), i * 16]);
    expect(steps([...inertia, [50, 660]])).toEqual([1, 1]);
  });

  it('ignores a brush of the trackpad', () => {
    expect(steps([[3, 0], [4, 16], [2, 32]])).toEqual([]);
  });
});
