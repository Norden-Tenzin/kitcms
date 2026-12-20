const enc = new TextEncoder();

/** Constant-time equality of two strings (compares SHA-256 digests, so lengths don't leak either). */
export async function tokensEqual(a: string, b: string): Promise<boolean> {
	const [da, db] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
	const x = new Uint8Array(da);
	const y = new Uint8Array(db);
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
	return diff === 0;
}
