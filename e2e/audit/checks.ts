/// <reference lib="dom" />
// Layout checks for one rendered admin page, run in the browser (`page.evaluate(findLayoutIssues, options)`).
// Finds what a screenshot shows but a functional test doesn't:
//   page-scroll  the page scrolls sideways
//   overlap      two in-flow children of one grid or flex container cover each other (a column growing over its
//                neighbour, like the edit form sliding under the sidebar card)
//   escape       an element sticks out of its parent, which doesn't scroll or clip it
//   clipped      a box that hides overflow cuts its content off (no ellipsis)
//   tap-target   on touch screens, a control smaller than 44 x 44 px (WCAG 2.5.5)
//   input-zoom   on touch screens, a text input under 16px, which makes iOS zoom in on focus
//   covered      (recorded by ./run.ts) a control the audit clicks is under another element and can't be clicked
// Must stay self-contained: Playwright sends the function's source to the page.

export interface LayoutIssue {
	kind: 'page-scroll' | 'overlap' | 'escape' | 'clipped' | 'tap-target' | 'input-zoom' | 'covered';
	/** A readable selector-like name for the element(s). */
	target: string;
	detail: string;
}

export interface LayoutCheckOptions {
	touch: boolean;
	/** The width the page was opened at. On a phone, a page wider than this makes the browser zoom out, which
	 * grows `window.innerWidth` to match: so compare with this, not with innerWidth. */
	viewportWidth: number;
}

export function findLayoutIssues(options: LayoutCheckOptions): LayoutIssue[] {
	const issues: LayoutIssue[] = [];
	const viewportWidth = options.viewportWidth;
	const tolerance = 1;

	const nameOf = (element: Element): string => {
		const tag = element.tagName.toLowerCase();
		const classes = [...element.classList]
			.filter((name) => !name.startsWith('svelte-'))
			.slice(0, 3);
		const path = element.getAttribute('data-path');
		const label = element.getAttribute('aria-label') ?? element.getAttribute('name');
		const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
		return [
			tag + classes.map((name) => `.${name}`).join(''),
			path ? `[data-path=${path}]` : '',
			label ? `[${label.slice(0, 30)}]` : '',
			!label && text && ['button', 'a', 'label', 'summary'].includes(tag) ? ` "${text}"` : '',
		].join('');
	};
	const isShown = (element: Element): boolean => {
		const style = getComputedStyle(element);
		if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
			return false;
		const box = element.getBoundingClientRect();
		return box.width > 0 && box.height > 0;
	};
	const outOfFlow = (element: Element): boolean =>
		['absolute', 'fixed'].includes(getComputedStyle(element).position);
	// A sticky element (a header that stays at the top) covers its siblings on purpose as the page scrolls.
	const sticky = (element: Element): boolean => getComputedStyle(element).position === 'sticky';
	// Marked by the app as intended, for every check or a comma-separated list of kinds.
	const ignored = (element: Element, kind: LayoutIssue['kind']): boolean => {
		const marked = element.closest('[data-audit-ignore]');
		if (!marked) return false;
		const kinds = marked.getAttribute('data-audit-ignore') ?? '';
		return (
			kinds === '' ||
			kinds
				.split(',')
				.map((name) => name.trim())
				.includes(kind)
		);
	};
	// Content drawn scaled down (a live preview's device frame) is wider than its box by design.
	const holdsScaledContent = (element: Element): boolean =>
		[...element.children].some((child) => getComputedStyle(child).transform !== 'none');
	const scrollsOrClipsX = (element: Element): boolean =>
		getComputedStyle(element).overflowX !== 'visible';
	const hiddenForScreenReadersOnly = (element: Element): boolean => {
		const style = getComputedStyle(element);
		return (
			style.position === 'absolute' &&
			(style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)')
		);
	};

	// 1. The page scrolls sideways.
	const scrollWidth = Math.max(document.documentElement.scrollWidth, window.innerWidth);
	if (scrollWidth > viewportWidth + tolerance) {
		const widest = [...document.querySelectorAll('body *')]
			.filter(
				(element) =>
					isShown(element) && element.getBoundingClientRect().right > viewportWidth + tolerance,
			)
			.filter(
				(element) =>
					!element.parentElement ||
					element.parentElement.getBoundingClientRect().right <= viewportWidth + tolerance,
			)
			.slice(0, 4)
			.map(nameOf);
		issues.push({
			kind: 'page-scroll',
			target: widest.join(' | ') || 'body',
			detail: `page is ${scrollWidth}px wide in a ${viewportWidth}px window${window.innerWidth > viewportWidth + tolerance ? ' (a phone zooms out to fit it)' : ''}`,
		});
	}

	// Skip what only screen readers get: the hidden element and everything inside it.
	const insideScreenReaderOnly = (element: Element): boolean => {
		for (let current: Element | null = element; current; current = current.parentElement)
			if (hiddenForScreenReadersOnly(current)) return true;
		return false;
	};
	const elements = [...document.querySelectorAll('body *')].filter(
		(element) => isShown(element) && !insideScreenReaderOnly(element),
	);

	for (const element of elements) {
		const style = getComputedStyle(element);
		const box = element.getBoundingClientRect();
		// The nearest ancestor with a box of its own (`display: contents` wrappers, like SvelteKit's root, have none).
		let parent = element.parentElement;
		while (parent && getComputedStyle(parent).display === 'contents') parent = parent.parentElement;

		// 2. Children of a grid or flex container that cover each other.
		if (
			(style.display.includes('grid') || style.display.includes('flex')) &&
			element.children.length > 1
		) {
			const children = [...element.children].filter(
				(child) =>
					isShown(child) && !outOfFlow(child) && !sticky(child) && !ignored(child, 'overlap'),
			);
			for (let first = 0; first < children.length; first++) {
				for (let second = first + 1; second < children.length; second++) {
					const firstBox = children[first]!.getBoundingClientRect();
					const secondBox = children[second]!.getBoundingClientRect();
					const width =
						Math.min(firstBox.right, secondBox.right) - Math.max(firstBox.left, secondBox.left);
					const height =
						Math.min(firstBox.bottom, secondBox.bottom) - Math.max(firstBox.top, secondBox.top);
					if (width > 2 && height > 2) {
						issues.push({
							kind: 'overlap',
							target: `${nameOf(children[first]!)} × ${nameOf(children[second]!)}`,
							detail: `overlap ${Math.round(width)}×${Math.round(height)}px inside ${nameOf(element)}`,
						});
					}
				}
			}
		}

		// 3. Sticks out of a parent that neither scrolls nor clips it.
		if (
			parent &&
			!outOfFlow(element) &&
			!scrollsOrClipsX(parent) &&
			!ignored(element, 'escape') &&
			parent !== document.body &&
			parent !== document.documentElement
		) {
			const parentBox = parent.getBoundingClientRect();
			const beyond = Math.max(box.right - parentBox.right, parentBox.left - box.left);
			if (beyond > tolerance + 1 && box.width > 8) {
				issues.push({
					kind: 'escape',
					target: nameOf(element),
					detail: `${Math.round(beyond)}px outside ${nameOf(parent)}`,
				});
			}
		}

		// 4. Content cut off by a box that hides overflow, without an ellipsis.
		if (
			['hidden', 'clip'].includes(style.overflowX) &&
			style.textOverflow !== 'ellipsis' &&
			!holdsScaledContent(element) &&
			!ignored(element, 'clipped') &&
			!['INPUT', 'TEXTAREA', 'SELECT', 'IMG', 'VIDEO', 'CANVAS', 'IFRAME'].includes(element.tagName)
		) {
			const cut = element.scrollWidth - element.clientWidth;
			if (cut > 2 && element.clientWidth > 0)
				issues.push({
					kind: 'clipped',
					target: nameOf(element),
					detail: `${cut}px of content cut off`,
				});
		}

		if (options.touch) {
			// 5. Small touch targets.
			const interactive = element.matches(
				'a[href], button, select, summary, input:not([type="hidden"]), textarea, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="switch"]',
			);
			const insideText =
				element.matches('a') &&
				Boolean(element.closest('p, li > p, .kc-richtext, [contenteditable]'));
			const checkable = element.matches('input[type="checkbox"], input[type="radio"]');
			if (
				interactive &&
				!insideText &&
				!ignored(element, 'tap-target') &&
				!checkable &&
				(box.height < 44 - tolerance || box.width < 44 - tolerance)
			) {
				issues.push({
					kind: 'tap-target',
					target: nameOf(element),
					detail: `${Math.round(box.width)}×${Math.round(box.height)}px`,
				});
			}
			// 6. Inputs that make iOS zoom in.
			const typesText = element.matches(
				'input:not([type]), input[type="text"], input[type="email"], input[type="search"], input[type="url"], input[type="number"], input[type="password"], input[type="tel"], input[type="date"], input[type="datetime-local"], textarea, select, [contenteditable="true"]',
			);
			if (typesText && Number.parseFloat(style.fontSize) < 16) {
				issues.push({
					kind: 'input-zoom',
					target: nameOf(element),
					detail: `font-size ${style.fontSize}`,
				});
			}
		}
	}
	return issues;
}
