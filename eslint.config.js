import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist/**', 'storage/**', 'node_modules/**', '.specify/**', '.claude/**', 'out/**', 'spike/**'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        // The report page shows scraped text: only React text nodes, never raw HTML (research R5).
        files: ['src/render/browser/**/*.{ts,tsx}'],
        rules: {
            'no-restricted-syntax': [
                'error',
                {
                    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
                    message: 'Raw HTML is forbidden in the report page.',
                },
                {
                    selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML)$/]',
                    message: 'Raw HTML is forbidden in the report page.',
                },
                {
                    selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
                    message: 'Raw HTML is forbidden in the report page.',
                },
            ],
        },
    },
);
