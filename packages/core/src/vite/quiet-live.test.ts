import { describe, expect, it } from 'vitest';
import { isLiveNotice } from './quiet-live';

const warning = (...classes: string[]) =>
	`You have defined bindings to the following internal Durable Objects:\n${classes.map((c) => `- {"name":"X","class_name":"${c}"}`).join('\n')}\nThese will not work in local development`;

describe('isLiveNotice', () => {
	it('matches only messages that are just about live editing', () => {
		expect(isLiveNotice(warning('KitcmsLive'))).toBe(true);
		expect(isLiveNotice('A DurableObjectNamespace in the config referenced the class "KitcmsLive", but no such Durable Object class is exported from the worker.')).toBe(true);
		expect(isLiveNotice(warning('KitcmsLive', 'Counter'))).toBe(false);
		expect(isLiveNotice(warning('Counter'))).toBe(false);
		expect(isLiveNotice('Error in KitcmsLive')).toBe(false);
	});
});
