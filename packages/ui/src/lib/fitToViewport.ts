/// <reference lib="dom" />
// Keeps a sticky element inside the window. A sticky column that is 100vh tall runs past the bottom of the
// window until the page has scrolled far enough for it to stick, so its lower part (the end of the preview,
// the save buttons) can't be seen. This sizes it to the room actually left below its current top, and again
// on scroll, resize and layout changes. While the element isn't sticky (narrow screens stack the columns),
// the inline size is removed and the stylesheet's own size applies.
import type { Action } from 'svelte/action';

export type FitProperty = 'height' | 'max-height';

export const fitToViewport: Action<HTMLElement, FitProperty | undefined> = (
	node,
	initialProperty,
) => {
	let property: FitProperty = initialProperty ?? 'height';
	let scheduledFrame = 0;

	const update = () => {
		scheduledFrame = 0;
		const style = getComputedStyle(node);
		if (style.position !== 'sticky') {
			node.style.removeProperty(property);
			return;
		}
		// The sticky offset is also kept free at the bottom, so the element sits evenly in the window.
		const stickyTop = Number.parseFloat(style.top) || 0;
		const top = Math.max(node.getBoundingClientRect().top, stickyTop);
		node.style.setProperty(property, `${Math.max(0, window.innerHeight - top - stickyTop)}px`);
	};
	const schedule = () => {
		if (!scheduledFrame) scheduledFrame = requestAnimationFrame(update);
	};

	update();
	window.addEventListener('scroll', schedule, { passive: true });
	window.addEventListener('resize', schedule);
	// Content above it can grow or shrink (messages, a field that opens) without any scroll or resize, and the
	// layout around it can change (a column added or removed), which can switch it between sticky and not.
	const layoutObserver = new ResizeObserver(schedule);
	layoutObserver.observe(document.body);
	if (node.parentElement) layoutObserver.observe(node.parentElement);

	return {
		update(nextProperty) {
			node.style.removeProperty(property);
			property = nextProperty ?? 'height';
			schedule();
		},
		destroy() {
			cancelAnimationFrame(scheduledFrame);
			window.removeEventListener('scroll', schedule);
			window.removeEventListener('resize', schedule);
			layoutObserver.disconnect();
		},
	};
};
