// Pointer geometry for controls drawn inside a screen rotated a quarter
// turn clockwise with CSS (see useLandscapeOnPhone): pointer events arrive
// in device coordinates, while the control reasons in its own, rotated
// axes. In that frame the control's visual x axis runs down the device and
// its visual y axis runs toward the device's left edge.

export const ROTATED_FRAME_SELECTOR = '[data-rotated="true"]';

export function inRotatedFrame(el: Element | null | undefined): boolean {
  return !!el?.closest(ROTATED_FRAME_SELECTOR);
}

/** A device-space movement expressed along the control's own axes. */
export function visualDelta(
  rotated: boolean,
  dx: number,
  dy: number,
): { dx: number; dy: number } {
  return rotated ? { dx: dy, dy: dx === 0 ? 0 : -dx } : { dx, dy };
}

export interface LocalPoint {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a pointer is inside `rect` (the element's bounding box in device
 * space), in the element's own axes and size.
 */
export function localPointIn(
  rect: { left: number; top: number; right: number; width: number; height: number },
  clientX: number,
  clientY: number,
  rotated: boolean,
): LocalPoint {
  if (!rotated) {
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  }
  return {
    x: clientY - rect.top,
    y: rect.right - clientX,
    width: rect.height,
    height: rect.width,
  };
}

export function localPoint(
  event: { clientX: number; clientY: number },
  el: HTMLElement,
): LocalPoint {
  return localPointIn(
    el.getBoundingClientRect(),
    event.clientX,
    event.clientY,
    inRotatedFrame(el),
  );
}
