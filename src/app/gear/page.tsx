'use client';

import { useMemo, useState } from 'react';

import PageLayout from '@/components/PageLayout';

type Point2D = { x: number; y: number };

const toFixed = (value: number) => Number(value.toFixed(3));

const generateGearOutline = (teeth: number, moduleSize: number) => {
  const pitchRadius = (teeth * moduleSize) / 2;
  const addendum = moduleSize;
  const dedendum = 1.25 * moduleSize;
  const rootRadius = Math.max(pitchRadius - dedendum, moduleSize * 1.2);
  const outerRadius = pitchRadius + addendum;
  const toothAngle = (Math.PI * 2) / teeth;

  const points: Point2D[] = [];

  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const start = tooth * toothAngle;

    points.push({
      x: rootRadius * Math.cos(start),
      y: rootRadius * Math.sin(start),
    });
    points.push({
      x: outerRadius * Math.cos(start + toothAngle * 0.28),
      y: outerRadius * Math.sin(start + toothAngle * 0.28),
    });
    points.push({
      x: outerRadius * Math.cos(start + toothAngle * 0.72),
      y: outerRadius * Math.sin(start + toothAngle * 0.72),
    });
    points.push({
      x: rootRadius * Math.cos(start + toothAngle),
      y: rootRadius * Math.sin(start + toothAngle),
    });
  }

  return { points, pitchRadius, outerRadius };
};

const polygonArea = (polygon: Point2D[]) => {
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const next = (i + 1) % polygon.length;
    area += polygon[i].x * polygon[next].y - polygon[next].x * polygon[i].y;
  }
  return area / 2;
};

const pointInTriangle = (p: Point2D, a: Point2D, b: Point2D, c: Point2D) => {
  const sign = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);

  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
};

const earClip = (polygon: Point2D[]) => {
  if (polygon.length < 3) {
    return [] as number[][];
  }

  const working = polygonArea(polygon) > 0 ? polygon : [...polygon].reverse();
  const indices = working.map((_, index) => index);
  const triangles: number[][] = [];

  while (indices.length > 3) {
    let earFound = false;

    for (let i = 0; i < indices.length; i += 1) {
      const prevIndex = indices[(i - 1 + indices.length) % indices.length];
      const currIndex = indices[i];
      const nextIndex = indices[(i + 1) % indices.length];

      const prev = working[prevIndex];
      const curr = working[currIndex];
      const next = working[nextIndex];

      const cross =
        (curr.x - prev.x) * (next.y - prev.y) -
        (curr.y - prev.y) * (next.x - prev.x);

      if (cross <= 0) {
        continue;
      }

      const hasPointInside = indices.some((checkIndex) => {
        if (
          checkIndex === prevIndex ||
          checkIndex === currIndex ||
          checkIndex === nextIndex
        ) {
          return false;
        }
        return pointInTriangle(working[checkIndex], prev, curr, next);
      });

      if (hasPointInside) {
        continue;
      }

      triangles.push([prevIndex, currIndex, nextIndex]);
      indices.splice(i, 1);
      earFound = true;
      break;
    }

    if (!earFound) {
      break;
    }
  }

  if (indices.length === 3) {
    triangles.push([indices[0], indices[1], indices[2]]);
  }

  return triangles;
};

const facetNormal = (
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number]
) => {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];

  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz) || 1;

  return [nx / length, ny / length, nz / length] as const;
};

const createStlFromOutline = (
  polygon: Point2D[],
  thickness: number,
  solidName: string
) => {
  const triangles = earClip(polygon);
  const topZ = thickness / 2;
  const bottomZ = -thickness / 2;
  const facets: string[] = [];

  const addFacet = (
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number]
  ) => {
    const normal = facetNormal(p1, p2, p3);
    facets.push(
      `facet normal ${toFixed(normal[0])} ${toFixed(normal[1])} ${toFixed(
        normal[2]
      )}`,
      '  outer loop',
      `    vertex ${toFixed(p1[0])} ${toFixed(p1[1])} ${toFixed(p1[2])}`,
      `    vertex ${toFixed(p2[0])} ${toFixed(p2[1])} ${toFixed(p2[2])}`,
      `    vertex ${toFixed(p3[0])} ${toFixed(p3[1])} ${toFixed(p3[2])}`,
      '  endloop',
      'endfacet'
    );
  };

  triangles.forEach(([a, b, c]) => {
    const va = polygon[a];
    const vb = polygon[b];
    const vc = polygon[c];

    addFacet([va.x, va.y, topZ], [vb.x, vb.y, topZ], [vc.x, vc.y, topZ]);
    addFacet(
      [vc.x, vc.y, bottomZ],
      [vb.x, vb.y, bottomZ],
      [va.x, va.y, bottomZ]
    );
  });

  for (let i = 0; i < polygon.length; i += 1) {
    const next = (i + 1) % polygon.length;
    const currentPoint = polygon[i];
    const nextPoint = polygon[next];

    addFacet(
      [currentPoint.x, currentPoint.y, bottomZ],
      [nextPoint.x, nextPoint.y, bottomZ],
      [nextPoint.x, nextPoint.y, topZ]
    );
    addFacet(
      [currentPoint.x, currentPoint.y, bottomZ],
      [nextPoint.x, nextPoint.y, topZ],
      [currentPoint.x, currentPoint.y, topZ]
    );
  }

  return `solid ${solidName}\n${facets.join('\n')}\nendsolid ${solidName}`;
};

const downloadStl = (stlContent: string, fileName: string) => {
  const blob = new Blob([stlContent], { type: 'model/stl' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};

export default function GearPage() {
  const [moduleSize, setModuleSize] = useState(2);
  const [smallTeeth, setSmallTeeth] = useState(18);
  const [largeTeeth, setLargeTeeth] = useState(36);
  const [thickness, setThickness] = useState(8);

  const smallGear = useMemo(
    () => generateGearOutline(smallTeeth, moduleSize),
    [moduleSize, smallTeeth]
  );
  const largeGear = useMemo(
    () => generateGearOutline(largeTeeth, moduleSize),
    [moduleSize, largeTeeth]
  );

  const viewBoxSize =
    Math.max(smallGear.outerRadius, largeGear.outerRadius) * 3;
  const centerDistance = smallGear.pitchRadius + largeGear.pitchRadius;

  return (
    <PageLayout activePath='/gear'>
      <div className='mx-auto max-w-6xl px-4 py-6 md:py-10 space-y-6'>
        <section className='rounded-2xl border border-gray-200 bg-white p-4 md:p-6 dark:border-gray-700 dark:bg-gray-900'>
          <h1 className='text-2xl font-bold text-gray-900 dark:text-gray-100'>
            線上齒輪編輯器
          </h1>
          <p className='mt-2 text-sm text-gray-600 dark:text-gray-300'>
            可調整齒輪尺寸與齒數，確認後直接下載 STL 模型。
          </p>
        </section>

        <section className='grid gap-6 lg:grid-cols-[380px_1fr]'>
          <div className='rounded-2xl border border-gray-200 bg-white p-4 space-y-4 dark:border-gray-700 dark:bg-gray-900'>
            <label className='block'>
              <span className='text-sm text-gray-700 dark:text-gray-200'>
                模數 (Module): {moduleSize.toFixed(1)} mm
              </span>
              <input
                type='range'
                min={1}
                max={8}
                step={0.1}
                value={moduleSize}
                onChange={(event) => setModuleSize(Number(event.target.value))}
                className='mt-2 w-full'
              />
            </label>

            <label className='block'>
              <span className='text-sm text-gray-700 dark:text-gray-200'>
                小齒輪齒數: {smallTeeth}
              </span>
              <input
                type='range'
                min={8}
                max={80}
                step={1}
                value={smallTeeth}
                onChange={(event) => setSmallTeeth(Number(event.target.value))}
                className='mt-2 w-full'
              />
            </label>

            <label className='block'>
              <span className='text-sm text-gray-700 dark:text-gray-200'>
                大齒輪齒數: {largeTeeth}
              </span>
              <input
                type='range'
                min={12}
                max={120}
                step={1}
                value={largeTeeth}
                onChange={(event) => setLargeTeeth(Number(event.target.value))}
                className='mt-2 w-full'
              />
            </label>

            <label className='block'>
              <span className='text-sm text-gray-700 dark:text-gray-200'>
                厚度: {thickness.toFixed(1)} mm
              </span>
              <input
                type='range'
                min={2}
                max={30}
                step={0.5}
                value={thickness}
                onChange={(event) => setThickness(Number(event.target.value))}
                className='mt-2 w-full'
              />
            </label>

            <div className='rounded-xl bg-gray-100 p-3 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300'>
              <p>中心距: {centerDistance.toFixed(2)} mm</p>
              <p>傳動比: {(largeTeeth / smallTeeth).toFixed(2)} : 1</p>
            </div>

            <div className='grid gap-2 sm:grid-cols-2'>
              <button
                onClick={() =>
                  downloadStl(
                    createStlFromOutline(
                      smallGear.points,
                      thickness,
                      'small_gear'
                    ),
                    `small-gear-${smallTeeth}T.stl`
                  )
                }
                className='rounded-lg bg-green-600 px-4 py-2 text-white hover:bg-green-700'
              >
                下載小齒輪 STL
              </button>
              <button
                onClick={() =>
                  downloadStl(
                    createStlFromOutline(
                      largeGear.points,
                      thickness,
                      'large_gear'
                    ),
                    `large-gear-${largeTeeth}T.stl`
                  )
                }
                className='rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700'
              >
                下載大齒輪 STL
              </button>
            </div>
          </div>

          <div className='rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900'>
            <svg
              viewBox={`${-viewBoxSize} ${-viewBoxSize} ${viewBoxSize * 2} ${
                viewBoxSize * 2
              }`}
              className='w-full h-[420px]'
            >
              <g transform={`translate(${-centerDistance / 2},0)`}>
                <polygon
                  points={smallGear.points
                    .map((p) => `${p.x},${p.y}`)
                    .join(' ')}
                  fill='rgba(34,197,94,0.2)'
                  stroke='rgb(34,197,94)'
                  strokeWidth={moduleSize * 0.3}
                />
              </g>
              <g transform={`translate(${centerDistance / 2},0)`}>
                <polygon
                  points={largeGear.points
                    .map((p) => `${p.x},${p.y}`)
                    .join(' ')}
                  fill='rgba(59,130,246,0.2)'
                  stroke='rgb(59,130,246)'
                  strokeWidth={moduleSize * 0.3}
                />
              </g>
            </svg>
          </div>
        </section>
      </div>
    </PageLayout>
  );
}
