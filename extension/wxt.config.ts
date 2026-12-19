import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';

// https://wxt.dev/api/config.html
export default defineConfig({
  manifestVersion: 3,
  srcDir: '.',
  zip: {
    artifactTemplate: 'scoutissues-{{version}}-{{browser}}.zip',
    sourcesTemplate: 'scoutissues-{{version}}-sources.zip',
    // Firefox reviewers rebuild from source: ship the whole pnpm workspace (minus the website)
    sourcesRoot: '..',
    excludeSources: [
      'site/**',
      'ScoutIssues-chrome/**',
      'store/**',
      '.github/**',
      '**/.output/**',
      '**/.wxt/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/node_modules/**',
    ],
  },
  vite: () => ({
    plugins: [preact()],
  }),
  manifest: ({ browser }) => {
    const isFirefox = browser === 'firefox';
    return {
      name: 'ScoutIssues',
      short_name: 'ScoutIssues',
      description:
        'Circle it. Say it. Ship it. Review any website, mark issues, explain by voice or text, and export an AI-ready zip.',
      homepage_url: 'https://github.com/prechy123/Scout-Issues',
      permissions: [
        'storage',
        'unlimitedStorage',
        'tabs',
        'scripting',
        'downloads',
        'activeTab',
        ...(isFirefox ? [] : ['offscreen', 'tabCapture']),
      ],
      host_permissions: ['<all_urls>'],
      commands: {
        'toggle-recording': {
          suggested_key: { default: 'Alt+Shift+R' },
          description: 'Start / stop recording a clip',
        },
        'mark-issue': {
          suggested_key: { default: 'Alt+Shift+M' },
          description: 'Circle an issue on the page',
        },
      },
      ...(isFirefox
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'scoutissues@prechy123.github.io',
                strict_min_version: '140.0',
                data_collection_permissions: { required: ['none'] },
              },
              gecko_android: { strict_min_version: '142.0' },
            },
          }
        : {}),
    };
  },
});
