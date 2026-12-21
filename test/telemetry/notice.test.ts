import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);

describe('privacy notice (spec 013 FR-012)', () => {
    it('the question field points to the Privacy section', () => {
        const schema = JSON.parse(readFileSync(new URL('.actor/input_schema.json', root), 'utf8')) as {
            properties: { question: { description: string } };
        };
        expect(schema.properties.question.description).toContain(
            'Questions are logged anonymously to improve the service (see Privacy in the README).',
        );
    });

    it('the README says what is saved, what is not, and for how long', () => {
        const readme = readFileSync(new URL('README.md', root), 'utf8');
        const section = readme.slice(readme.indexOf('## Privacy'));
        expect(section).toContain('**What is saved**');
        expect(section).toContain('**What is never saved**');
        expect(section).toContain('6 months');
        expect(section).toContain('not sold or shared');
    });
});
