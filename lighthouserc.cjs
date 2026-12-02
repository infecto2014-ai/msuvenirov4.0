const desktop = process.env.LH_PROFILE === 'desktop';
const kib = 1024;
// Transfer budgets in KiB for a cold visit before analytics consent.
// Route, mobile total, desktop total, JavaScript, CSS, fonts, mobile LCP/TBT (ms).
const budgets = [
  ['index', 1120, 1200, 108, 36, 112, 3200, 1000],
  ['pechat-na-futbolkah', 544, 576, 64, 32, 144, 2500, 1150],
  ['pechat-na-kruzhkah', 432, 552, 100, 32, 144, 2900, 550],
  ['korporativnym-klientam', 592, 752, 52, 24, 112, 3100, 375],
  ['portfolio', 1152, 1696, 52, 24, 144, 2800, 650],
  ['konstruktor', 344, 376, 208, 32, 96, 3900, 200],
];
const limit = (amount) => ['error', { maxNumericValue: amount * kib }];

module.exports = {
  ci: {
    collect: {
      staticDistDir: './preview-dist',
      url: budgets.map(([route]) => route === 'index' ? '/' : `/${route}.html`),
      numberOfRuns: 3,
      settings: { onlyCategories: ['performance'], ...(desktop && { preset: 'desktop' }) },
    },
    assert: {
      assertMatrix: [
        {
          matchingUrlPattern: '.*',
          aggregationMethod: 'median',
          assertions: {
            'categories:performance': ['warn', { minScore: desktop ? 0.95 : 0.90 }],
            'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
            'first-contentful-paint': ['warn', { maxNumericValue: 1800 }],
            'total-blocking-time': ['warn', { maxNumericValue: 200 }],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'resource-summary:third-party:count': ['error', { maxNumericValue: 0 }],
          },
        },
        ...budgets.map(([route, mobileSize, desktopSize, js, css, fonts, lcp, tbt]) => ({
          matchingUrlPattern: route === 'index' ? '/(?:index\\.html)?$' : `/${route}(?:\\.html)?$`,
          aggregationMethod: 'median',
          assertions: {
            'resource-summary:total:size': limit(desktop ? desktopSize : mobileSize),
            'resource-summary:script:size': limit(js),
            'resource-summary:stylesheet:size': limit(css),
            'resource-summary:font:size': limit(fonts),
            'largest-contentful-paint': ['error', { maxNumericValue: desktop ? 1200 : lcp }],
            'total-blocking-time': ['error', { maxNumericValue: desktop ? 225 : tbt }],
          },
        })),
      ],
    },
  },
};
