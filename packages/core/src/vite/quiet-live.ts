/// <reference types="node" />
// Wrangler's dev proxy warns that the app's own Durable Objects don't run in it. That is true for the proxy
// and wrong for live editing, which ./live-dev.ts runs in a Worker of its own. Other warnings stay.

const BINDINGS = /defined bindings to the following internal Durable Objects:([\s\S]*?)These will not work/;

/** True for a message that is only about live editing's Durable Object. */
export function isLiveNotice(text: string): boolean {
	if (/referenced the class "KitcmsLive", but no such Durable Object class is exported/.test(text)) return true;
	const listed = BINDINGS.exec(text)?.[1]?.match(/"class_name":"[^"]*"/g);
	return listed !== undefined && listed !== null && listed.every((c) => c === '"class_name":"KitcmsLive"');
}

/** Runs `start`, leaving those messages out of the terminal. workerd prints one shortly after it has started. */
export async function withoutLiveNotices<T>(start: () => T | Promise<T>): Promise<T> {
	const undo = [process.stdout, process.stderr].map((stream) => {
		const write = stream.write;
		const filtered = function (this: typeof stream, chunk: string | Uint8Array, ...rest: unknown[]) {
			if (typeof chunk === 'string' && isLiveNotice(chunk)) {
				const done = rest.find((r) => typeof r === 'function') as (() => void) | undefined;
				if (done) process.nextTick(done);
				return true;
			}
			return (write as (...a: unknown[]) => boolean).call(stream, chunk, ...rest);
		} as typeof stream.write;
		stream.write = filtered;
		return () => {
			if (stream.write === filtered) stream.write = write;
		};
	});
	try {
		return await start();
	} finally {
		setTimeout(() => undo.forEach((u) => u()), 3000).unref();
	}
}
