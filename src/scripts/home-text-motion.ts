// Shared by the arrival observer and the two independently loaded GSAP galleries.
export const softHomeQuery = document.body.classList.contains('home-landing')
  ? '(width < 50rem), (pointer: coarse)'
  : 'not all';
