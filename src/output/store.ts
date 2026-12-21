import { Actor, KeyValueStore } from 'apify';

/** Where the run output goes (research R1, R2). Injected, so the pipeline runs in tests without the platform. */
export interface OutputStore {
    /** Saves a record of the run's default key-value store. Throws if it cannot be saved. */
    saveRecord(key: string, value: string, contentType: string): Promise<void>;
    /** Pushes the summary, the only item of the run's default dataset. */
    pushSummary(item: Record<string, unknown>): Promise<void>;
    /** Link that opens the record without an Apify account; signed when the store is private. */
    publicUrl(key: string): Promise<string>;
    setStatus(message: string, terminal: boolean): Promise<void>;
}

/** Real store on the Apify SDK. Excluded from unit tests (covered by the local SDK integration test). */
export function createApifyOutputStore(): OutputStore {
    return {
        async saveRecord(key, value, contentType) {
            await Actor.setValue(key, value, { contentType });
        },
        async pushSummary(item) {
            // No event name: we charge per place, not per dataset item (research R3).
            await Actor.pushData(item);
        },
        async publicUrl(key) {
            const store = await KeyValueStore.open();
            const url = await store.getPublicUrl(key);
            if (!url) throw new Error(`No public URL for record "${key}"`);
            return url;
        },
        async setStatus(message, terminal) {
            await Actor.setStatusMessage(message, { isStatusMessageTerminal: terminal });
        },
    };
}
