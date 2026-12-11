type Point = readonly [number, number];

export type CameraFraming = {
  startZoom: number;
  endZoom: number;
  startCenter: Point;
  endCenter: Point;
  motionWindow: Point;
};

/** Sample an aspect-matched input canvas, with an optional frame offset into its full camera move. */
export function subpixelCameraFilter(camera: CameraFraming, frameCount: number, frameOffset = 0): string {
  if (!Number.isSafeInteger(frameCount) || frameCount < 1 ||
      !Number.isSafeInteger(frameOffset) || frameOffset < 0 || frameOffset >= frameCount) {
    throw new Error('Invalid camera frame count or offset');
  }
  const [start, end] = camera.motionWindow;
  if (![camera.startZoom, camera.endZoom].every(value => Number.isFinite(value) && value >= 1) ||
      ![...camera.startCenter, ...camera.endCenter, start, end]
        .every(value => Number.isFinite(value) && value >= 0 && value <= 1) ||
      start >= end) {
    throw new Error('Invalid camera framing');
  }

  // The perspective filter starts its incoming frame count at one.
  const progress = `clip(((in-1+${frameOffset})/${Math.max(1, frameCount - 1)}-${start})/(${end}-${start}),0,1)`;
  const eased = `(${progress}*${progress}*(3-2*${progress}))`;
  const interpolate = (from: number, to: number) => from === to ? String(from) : `(${from}+(${to}-${from})*${eased})`;
  const zoom = interpolate(camera.startZoom, camera.endZoom);
  const x = interpolate(camera.startCenter[0], camera.endCenter[0]);
  const y = interpolate(camera.startCenter[1], camera.endCenter[1]);

  const left = `clip(W*${x}-W/(2*${zoom}),0,W-W/${zoom})`;
  const top = `clip(H*${y}-H/(2*${zoom}),0,H-H/${zoom})`;
  const right = `${left}+W/${zoom}`;
  const bottom = `${top}+H/${zoom}`;
  const still = camera.startZoom === camera.endZoom &&
    camera.startCenter.every((value, axis) => value === camera.endCenter[axis]);

  return [
    `perspective=x0='${left}':y0='${top}'`, `x1='${right}':y1='${top}'`,
    `x2='${left}':y2='${bottom}'`, `x3='${right}':y3='${bottom}'`,
    'sense=source', 'interpolation=cubic', still ? 'eval=init' : 'eval=frame',
  ].join(':');
}
