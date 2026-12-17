import {defineConfig} from '@eslint/config-helpers';
import gnome from 'eslint-config-gnome';
import globals from 'globals';

export default defineConfig([
    gnome.configs.recommended,
    {
        ignores: ['dist', 'node_modules', 'ambient.d.ts'],
    }, {
        files: ['src/**'],
        languageOptions: {
            globals: {
                global: 'readonly',
            },
        },
    }, {
        files: ['tools/**'],
        languageOptions: {
            globals: globals.node,
        },
    },
]);
