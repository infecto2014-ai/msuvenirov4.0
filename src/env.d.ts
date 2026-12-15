/// <reference path="../.astro/types.d.ts" />

declare namespace Astro {
  interface ClientDirectives {
    'client:order'?: boolean;
  }
}
