// Share the same fluid scale across Astro component styles and imported stylesheets.
// Viewport-sized dialogs, backdrops and media queries still use the actual window.
export function layoutUnits() {
  return {
    postcssPlugin: 'bounded-layout-units',
    Once(root) {
      const file = root.source?.input.file?.replaceAll('\\', '/');
      if (!file?.includes('/src/') || file.includes('/node_modules/')) return;
      root.walkDecls(declaration => {
        if (!declaration.value.includes('vw') || !declaration.value.includes('clamp(')) return;
        declaration.value = declaration.value.replace(/(-?(?:\d*\.)?\d+)vw\b/g,
          (_, value) => `calc(${value} * var(--layout-vw))`);
      });
    },
  };
}
